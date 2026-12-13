// Outbound adapters: how one event envelope is delivered to each CRM. An adapter only shapes the HTTP request
// (URL, headers, body); signing, retries and logging are done once by the outbox (lib/crm.server.js).
//
// Every request carries the Fintex signature so any CRM can authenticate it:
//   X-Fintex-Timestamp: unix seconds
//   X-Fintex-Signature: sha256=<hex HMAC-SHA256(signing secret, "<timestamp>.<raw body>")>
//   X-Fintex-Event, X-Fintex-Delivery (event id, stable across retries: use it to de-duplicate)

const encoder = new TextEncoder();

export async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return diff === 0;
}

function authHeaders(connection, secrets) {
  if (connection.auth_mode === "bearer" && secrets.auth_token) return { Authorization: `Bearer ${secrets.auth_token}` };
  if (connection.auth_mode === "header" && secrets.auth_token && connection.auth_header) return { [connection.auth_header]: secrets.auth_token };
  return {};
}

// Flat key/value payload for no-code tools (Zapier, Make): client_email, payment_amount…
function flatten(object, prefix = "", out = {}) {
  for (const [key, value] of Object.entries(object ?? {})) {
    const name = prefix ? `${prefix}_${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) flatten(value, name, out);
    else out[name] = Array.isArray(value) ? JSON.stringify(value) : value;
  }
  return out;
}

const envelopeBody = (envelope) => envelope;
const flatBody = (envelope) => ({ event: envelope.type, event_id: envelope.id, occurred_at: envelope.occurred_at, ...flatten(envelope.data) });

const ADAPTERS = {
  atlas: { body: envelopeBody },
  generic: { body: (envelope, connection) => (connection.payload_format === "flat" ? flatBody(envelope) : envelopeBody(envelope)) },
  zapier: { body: flatBody },
  make: { body: flatBody },
  hubspot: { body: flatBody },
};

export async function buildDelivery(connection, envelope, secrets) {
  const adapter = ADAPTERS[connection.provider] ?? ADAPTERS.generic;
  const body = JSON.stringify(adapter.body(envelope, connection));
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const headers = {
    "Content-Type": "application/json",
    "User-Agent": "FintexCapital-CRM/2.0",
    "X-Fintex-Event": envelope.type,
    "X-Fintex-Delivery": envelope.id,
    "X-Fintex-Timestamp": timestamp,
    ...authHeaders(connection, secrets),
  };
  if (secrets.signing_secret) headers["X-Fintex-Signature"] = `sha256=${await hmacHex(secrets.signing_secret, `${timestamp}.${body}`)}`;
  return { url: connection.webhook_url, headers, body };
}

// Inbound webhook from a CRM (commands pushed to /api/crm/v1/webhook/<connection>): same signature scheme,
// computed with the connection's inbound secret; requests older than 5 minutes are refused (replay).
export async function verifyInbound(request, rawBody, secret) {
  if (!secret) return false;
  const timestamp = request.headers.get("x-fintex-timestamp") ?? "";
  const signature = (request.headers.get("x-fintex-signature") ?? "").replace(/^sha256=/, "");
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!timestamp || !Number.isFinite(age) || age > 300) return false;
  return safeEqual(signature, await hmacHex(secret, `${timestamp}.${rawBody}`));
}
