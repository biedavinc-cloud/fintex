// Zota (Zotapay) hosted deposit — https://doc.zota.com/deposit/1.0/
//   POST {base}/api/v1/deposit/request/{EndpointID}/  JSON, signature = SHA256(EndpointID + merchantOrderID +
//        orderAmount + customerEmail + MerchantSecretKey) → data.depositUrl, data.orderID
//   GET  {base}/api/v1/query/order-status/?merchantID&merchantOrderID&orderID&timestamp&signature,
//        signature = SHA256(MerchantID + merchantOrderID + orderID + timestamp + MerchantSecretKey)
//        → data.status CREATED|PROCESSING|PENDING|APPROVED|DECLINED|FILTERED|ERROR|UNKNOWN, data.amount, data.currency
//   Callback: signature = SHA256(EndpointID + orderID + merchantOrderID + status + amount + customerEmail + secret);
//        the merchant must answer HTTP 200.
// Base URLs: sandbox https://api.zotapay-sandbox.com, live https://api.zotapay.com. One endpoint ID per currency.
// The redirect and the callback are never trusted on their own: the order status is re-read before crediting.
import { getPspCredentials } from "@/lib/vault.server";
import { localAmount } from "@/lib/psp-fx.server";

const BASES = { sandbox: "https://api.zotapay-sandbox.com", live: "https://api.zotapay.com" };

async function credentials() {
  const creds = await getPspCredentials("zota");
  if (!creds.merchant_id || !creds.merchant_secret_key || !creds.endpoint_id) throw new Error("Zota n'est pas encore configuré par le desk.");
  return {
    base: BASES[creds.environment === "live" ? "live" : "sandbox"],
    merchantId: creds.merchant_id,
    secret: creds.merchant_secret_key,
    endpointId: creds.endpoint_id,
    currency: creds.currency || "USD",
    fxRate: Number(creds.fx_rate) || null,
  };
}

async function sha256(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function zotaDeposit({ merchantOrderId, usdAmount, customer, redirectUrl, checkoutUrl, callbackUrl }) {
  const c = await credentials();
  const quote = await localAmount(usdAmount, c.currency, c.fxRate);
  const orderAmount = quote.amount.toFixed(2);
  const body = {
    merchantOrderID: merchantOrderId,
    merchantOrderDesc: `Dépôt Fintex Capital ${merchantOrderId}`,
    orderAmount,
    orderCurrency: quote.currency,
    customerEmail: customer.email,
    customerFirstName: customer.firstName,
    customerLastName: customer.lastName,
    customerAddress: customer.address,
    customerCountryCode: customer.countryCode,
    customerCity: customer.city,
    customerZipCode: customer.zip,
    customerPhone: customer.phone,
    customerIP: customer.ip,
    redirectUrl,
    callbackUrl,
    checkoutUrl,
    customParam: JSON.stringify({ order: merchantOrderId }),
    language: customer.language === "fr" ? "fr" : "en",
    signature: await sha256(`${c.endpointId}${merchantOrderId}${orderAmount}${customer.email}${c.secret}`),
  };
  const response = await fetch(`${c.base}/api/v1/deposit/request/${encodeURIComponent(c.endpointId)}/`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok || String(json?.code) !== "200" || !json?.data?.depositUrl) {
    console.error("zota_deposit", response.status, json?.message ?? "");
    throw new Error(`Zota a refusé la demande de paiement${json?.message ? ` : ${json.message}` : ""}.`);
  }
  return { url: json.data.depositUrl, orderId: json.data.orderID, amount: Number(orderAmount), currency: quote.currency, rate: quote.rate };
}

export async function zotaStatus({ merchantOrderId, orderId }) {
  const c = await credentials();
  const timestamp = String(Math.floor(Date.now() / 1000));
  const params = new URLSearchParams({
    merchantID: c.merchantId,
    merchantOrderID: merchantOrderId,
    orderID: orderId,
    timestamp,
    signature: await sha256(`${c.merchantId}${merchantOrderId}${orderId}${timestamp}${c.secret}`),
  });
  const response = await fetch(`${c.base}/api/v1/query/order-status/?${params}`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10000) });
  const json = await response.json().catch(() => ({}));
  if (!response.ok || String(json?.code) !== "200" || !json?.data) throw new Error(`Zota indisponible (HTTP ${response.status}).`);
  return {
    status: String(json.data.status ?? "PROCESSING").toUpperCase(),
    amount: Number(json.data.amount),
    currency: String(json.data.currency ?? "").toUpperCase(),
    providerRef: json.data.processorTransactionID || json.data.orderID || null,
    error: json.data.errorMessage || "",
  };
}

// Callback signature check (the status is re-read from Zota afterwards in any case).
export async function zotaVerifyCallback(body) {
  const c = await credentials();
  const expected = await sha256(
    `${c.endpointId}${body.orderID ?? ""}${body.merchantOrderID ?? ""}${body.status ?? ""}${body.amount ?? ""}${body.customerEmail ?? ""}${c.secret}`
  );
  return typeof body.signature === "string" && body.signature.toLowerCase() === expected;
}
