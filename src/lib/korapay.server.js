// Korapay (Kora) hosted checkout — https://developers.korapay.com/docs/checkout-redirect
//   POST https://api.korapay.com/merchant/api/v1/charges/initialize   Authorization: Bearer <secret key>
//        { amount, currency, reference, redirect_url, notification_url, customer: { name, email }, metadata }
//        → data.checkout_url
//   GET  https://api.korapay.com/merchant/api/v1/charges/{reference} → data.status success|processing|pending|failed,
//        data.amount, data.currency
//   Webhook: header x-korapay-signature = HMAC-SHA256(secret key, JSON.stringify(body.data)), hex.
// Test and live are chosen by the key (sk_test_… / sk_live_…). The notification is never trusted on its own:
// every confirmation re-reads the charge from Korapay and checks amount and currency before crediting.
import { getPspCredentials } from "@/lib/vault.server";
import { localAmount } from "@/lib/psp-fx.server";

const BASE = "https://api.korapay.com/merchant/api/v1";

async function credentials() {
  const creds = await getPspCredentials("korapay");
  if (!creds.secret_key) throw new Error("Korapay n'est pas encore configuré par le desk.");
  return { secret: creds.secret_key, currency: creds.currency || "USD", fxRate: Number(creds.fx_rate) || null };
}

export async function korapayQuote(usdAmount) {
  const { currency, fxRate } = await credentials();
  return localAmount(usdAmount, currency, fxRate, { integer: currency !== "USD" });
}

export async function korapayInitialize({ reference, usdAmount, customer, redirectUrl, notificationUrl, orderId }) {
  const { secret } = await credentials();
  const quote = await korapayQuote(usdAmount);
  const response = await fetch(`${BASE}/charges/initialize`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      amount: quote.amount,
      currency: quote.currency,
      reference,
      redirect_url: redirectUrl,
      notification_url: notificationUrl,
      narration: `Dépôt Fintex Capital ${reference}`,
      customer: { name: customer.name || customer.email, email: customer.email },
      metadata: { order_id: orderId },
    }),
    signal: AbortSignal.timeout(15000),
  });
  const body = await response.json().catch(() => ({}));
  const url = body?.data?.checkout_url;
  if (!response.ok || !body?.status || !url) {
    console.error("korapay_initialize", response.status, body?.message ?? "");
    throw new Error(`Korapay a refusé la demande de paiement${body?.message ? ` : ${body.message}` : ""}.`);
  }
  return { url, ...quote };
}

export async function korapayStatus(reference) {
  const { secret } = await credentials();
  const response = await fetch(`${BASE}/charges/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${secret}`, Accept: "application/json" },
    signal: AbortSignal.timeout(10000),
  });
  const body = await response.json().catch(() => ({}));
  if (response.status === 404) return { status: "NOT_FOUND" };
  if (!response.ok || !body?.data) throw new Error(`Korapay indisponible (HTTP ${response.status}).`);
  return {
    status: String(body.data.status ?? "pending").toUpperCase(),
    amount: Number(body.data.amount),
    currency: String(body.data.currency ?? "").toUpperCase(),
    providerRef: body.data.transaction_reference ?? body.data.payment_reference ?? null,
    method: body.data.payment_method ?? body.data.channel ?? null,
  };
}

const hex = (buffer) => [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");

// Checks x-korapay-signature against the data object of the notification.
export async function korapayVerifySignature(data, signature) {
  if (!signature || !data) return false;
  const { secret } = await credentials();
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(JSON.stringify(data))));
  return expected.length === signature.length && expected === String(signature).toLowerCase();
}
