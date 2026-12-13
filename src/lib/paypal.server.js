// PayPal Checkout (Orders v2) — https://developer.paypal.com/docs/api/orders/v2/
//   POST /v1/oauth2/token (client credentials) → POST /v2/checkout/orders (intent CAPTURE, USD)
//   → client approves on PayPal (account or card) → POST /v2/checkout/orders/{id}/capture.
// The capture result (status COMPLETED, amount, currency) is what credits the deposit.
import { getPspCredentials } from "@/lib/vault.server";

async function session() {
  const creds = await getPspCredentials("paypal");
  if (!creds.client_id || !creds.client_secret) throw new Error("PayPal n'est pas encore configuré par le desk.");
  const base = creds.environment === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
  const response = await fetch(`${base}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${creds.client_id}:${creds.client_secret}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`PayPal a refusé les identifiants (HTTP ${response.status}).`);
  const { access_token: token } = await response.json();
  return { base, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" } };
}

export async function paypalCreateOrder({ reference, orderId, amount, returnUrl, cancelUrl }) {
  const { base, headers } = await session();
  const response = await fetch(`${base}/v2/checkout/orders`, {
    method: "POST",
    headers: { ...headers, "PayPal-Request-Id": `fintex-${orderId}` },
    body: JSON.stringify({
      intent: "CAPTURE",
      purchase_units: [
        {
          reference_id: reference,
          custom_id: orderId,
          description: `Dépôt Fintex Capital ${reference}`,
          amount: { currency_code: "USD", value: Number(amount).toFixed(2) },
        },
      ],
      payment_source: {
        paypal: {
          experience_context: {
            brand_name: "Fintex Capital",
            user_action: "PAY_NOW",
            shipping_preference: "NO_SHIPPING",
            return_url: returnUrl,
            cancel_url: cancelUrl,
          },
        },
      },
    }),
    signal: AbortSignal.timeout(15000),
  });
  const body = await response.json().catch(() => ({}));
  const link = (body.links ?? []).find((item) => item.rel === "payer-action" || item.rel === "approve")?.href;
  if (!response.ok || !link) {
    console.error("paypal_create", response.status, body?.name ?? "", body?.message ?? "");
    throw new Error("PayPal a refusé la demande de paiement.");
  }
  return { id: body.id, url: link };
}

// Card-only checkout embedded in our page (no redirection): the order carries no payment source; the PayPal JS
// SDK (Card Fields, or the card button as fallback) attaches the card the client types in our page, handles
// 3-D Secure in place, then the server captures.
export async function paypalCreateCardOrder({ reference, orderId, amount }) {
  const { base, headers } = await session();
  const response = await fetch(`${base}/v2/checkout/orders`, {
    method: "POST",
    headers: { ...headers, "PayPal-Request-Id": `fintex-card-${orderId}` },
    body: JSON.stringify({
      intent: "CAPTURE",
      purchase_units: [
        {
          reference_id: reference,
          custom_id: orderId,
          description: `Dépôt Fintex Capital ${reference}`,
          soft_descriptor: "FINTEX CAPITAL",
          amount: { currency_code: "USD", value: Number(amount).toFixed(2) },
        },
      ],
    }),
    signal: AbortSignal.timeout(15000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.id) {
    console.error("paypal_create_card", response.status, body?.name ?? "", body?.message ?? "");
    throw new Error("PayPal a refusé la demande de paiement.");
  }
  return { id: body.id };
}

// Public part of the configuration (the client id is public by design: it loads the PayPal JS SDK).
export async function paypalPublicConfig() {
  const creds = await getPspCredentials("paypal");
  if (!creds.client_id) throw new Error("PayPal n'est pas encore configuré par le desk.");
  return { clientId: creds.client_id, environment: creds.environment === "live" ? "live" : "sandbox" };
}

// Captures an approved order (idempotent: an order already captured is read back instead).
export async function paypalCapture(paypalOrderId) {
  const { base, headers } = await session();
  let response = await fetch(`${base}/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`, {
    method: "POST",
    headers: { ...headers, "PayPal-Request-Id": `capture-${paypalOrderId}` },
    signal: AbortSignal.timeout(15000),
  });
  let body = await response.json().catch(() => ({}));
  if (!response.ok) {
    // Not approved yet, or already captured: read the order's current state.
    response = await fetch(`${base}/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}`, { headers, signal: AbortSignal.timeout(10000) });
    body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`PayPal indisponible (HTTP ${response.status}).`);
  }
  const capture = body.purchase_units?.[0]?.payments?.captures?.[0];
  return {
    status: String(capture?.status ?? body.status ?? "CREATED").toUpperCase(),
    orderStatus: String(body.status ?? "").toUpperCase(),
    amount: Number(capture?.amount?.value ?? body.purchase_units?.[0]?.amount?.value),
    currency: capture?.amount?.currency_code ?? body.purchase_units?.[0]?.amount?.currency_code,
    captureId: capture?.id ?? null,
  };
}
