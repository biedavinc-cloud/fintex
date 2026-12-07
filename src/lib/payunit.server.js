// PayUnit hosted checkout (Mobile Money: Orange Money, MTN; cards) — https://developer.payunit.net
//   POST /api/gateway/initialize        { total_amount, currency: "XAF", transaction_id, return_url, notify_url }
//   GET  /api/gateway/paymentstatus/:id → data.transaction_status: PENDING | FAILED | CANCELLED | SUCCESS
// Headers: Authorization Basic base64(api_user:api_password), x-api-key (application token), mode test|live.
// PayUnit settles in XAF only: the USD deposit is converted at the EUR peg (1 EUR = 655.957 XAF) and the
// live EUR/USD rate. The notification is never trusted on its own: every confirmation re-reads the status
// from PayUnit and checks the amount before crediting.
import { queryOne } from "@/lib/db.server";
import { getPspCredentials } from "@/lib/vault.server";

const BASE = "https://gateway.payunit.net";
const XAF_PER_EUR = 655.957;

async function headers() {
  const creds = await getPspCredentials("payunit");
  if (!creds.api_user || !creds.api_password || !creds.api_key) {
    throw new Error("PayUnit n'est pas encore configuré par le desk.");
  }
  return {
    "Content-Type": "application/json",
    Accept: "application/json",
    Authorization: `Basic ${btoa(`${creds.api_user}:${creds.api_password}`)}`,
    "x-api-key": creds.api_key,
    mode: creds.mode === "test" ? "test" : "live",
  };
}

// XAF per USD from the latest EUR/USD quote (refused if older than a day).
export async function usdToXafRate() {
  const row = await queryOne(
    "select mid from market_quotes where symbol = 'EUR/USD' and fetched_at > now() - interval '1 day'"
  );
  const eurusd = Number(row?.mid);
  if (!Number.isFinite(eurusd) || eurusd <= 0) throw new Error("Taux de conversion USD/XAF indisponible. Réessayez dans un instant.");
  return XAF_PER_EUR / eurusd;
}

export async function payunitInitialize({ transactionId, amountXaf, returnUrl, notifyUrl }) {
  const response = await fetch(`${BASE}/api/gateway/initialize`, {
    method: "POST",
    headers: await headers(),
    body: JSON.stringify({
      total_amount: amountXaf,
      currency: "XAF",
      transaction_id: transactionId,
      return_url: returnUrl,
      notify_url: notifyUrl,
    }),
    signal: AbortSignal.timeout(15000),
  });
  const body = await response.json().catch(() => ({}));
  const url = body?.data?.transaction_url;
  if (!response.ok || !url) {
    console.error("payunit_initialize", response.status, body?.message ?? "");
    throw new Error(`PayUnit a refusé la demande de paiement${body?.message ? ` : ${body.message}` : ""}.`);
  }
  return { url, providerId: body.data.t_id ?? null };
}

export async function payunitStatus(transactionId) {
  const response = await fetch(`${BASE}/api/gateway/paymentstatus/${encodeURIComponent(transactionId)}`, {
    headers: await headers(),
    signal: AbortSignal.timeout(10000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`PayUnit indisponible (HTTP ${response.status}).`);
  return {
    status: String(body?.data?.transaction_status ?? "PENDING").toUpperCase(),
    amount: Number(body?.data?.transaction_amount),
    currency: body?.data?.transaction_currency ?? "XAF",
    gateway: body?.data?.transaction_gateway ?? null,
    providerRef: body?.data?.purchaseRef ?? null,
  };
}
