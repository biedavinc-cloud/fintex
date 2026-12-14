// CPAY (cpay.world) — crypto hosted checkout, non-custodial. Docs: https://docs.cpay.world/for-developers/api/using-api-for-checkout/
//   POST https://api.cpay.world/api/public/auth { publicKey, privateKey } → { token }   (Bearer token, ~24 h)
//   GET  /api/public/currency?page=1&limit=… → currencies[{ _id, name, nodeType }]
//   POST /api/public/checkout/sale { expireTime, currencies:[_id], collectName, collectEmail, productName,
//        description, price, fiatCurrency, metadata, linkSite } → data { _id, identifier, price, fiatCurrency }
//   Hosted page: https://app.cpay.world/checkout/{identifier} (the page creates the charge itself)
//   GET  /api/public/checkout/{checkoutId}/charge-list → entities[{ id, systemStatus New|Pending|Done|Expired|Failed }]
// One checkout is created per deposit, priced at the exact USD amount. CPAY's callbacks are encrypted per wallet
// and are never trusted: a deposit is credited only after the checkout is re-read from the API with the
// merchant's keys (price and currency checked) and one of its charges is "Done".
import { getPspCredentials } from "@/lib/vault.server";

const API = "https://api.cpay.world";
const DEFAULT_CURRENCIES = "USDT,USDC,BTC,ETH";

let tokenCache = null; // { key, token, until }
let currencyCache = null; // { key, list, until }

async function credentials() {
  const creds = await getPspCredentials("cpay");
  if (!creds.public_key || !creds.private_key) throw new Error("CPAY n'est pas encore configuré par le desk.");
  return {
    publicKey: String(creds.public_key).trim(),
    privateKey: String(creds.private_key).trim(),
    currencies: String(creds.currencies || DEFAULT_CURRENCIES)
      .split(/[\s,;]+/)
      .map((name) => name.trim().toUpperCase())
      .filter(Boolean),
    pageBase: (String(creds.checkout_base || "").trim() || "https://app.cpay.world").replace(/\/+$/, ""),
  };
}

export async function cpayAuth(publicKey, privateKey) {
  const response = await fetch(`${API}/api/public/auth`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ publicKey, privateKey }),
    signal: AbortSignal.timeout(10000),
  });
  const body = await response.json().catch(() => ({}));
  const token = body?.token ?? body?.data?.token;
  if (response.status === 401 || response.status === 403 || (response.status === 400 && !token)) {
    const error = new Error("CPAY a refusé les clés (public key / private key).");
    error.status = 401;
    throw error;
  }
  if (!response.ok || !token) throw new Error(`CPAY indisponible (HTTP ${response.status}).`);
  return token;
}

async function token(creds, fresh = false) {
  const key = creds.publicKey;
  if (!fresh && tokenCache?.key === key && tokenCache.until > Date.now()) return tokenCache.token;
  const value = await cpayAuth(creds.publicKey, creds.privateKey);
  tokenCache = { key, token: value, until: Date.now() + 6 * 3600_000 };
  return value;
}

// Authenticated call; a 401 (expired token) is retried once with a fresh token.
async function call(creds, path, { method = "GET", body } = {}) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await fetch(`${API}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${await token(creds, attempt > 0)}`,
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
    if (response.status === 401 && attempt === 0) continue;
    const json = await response.json().catch(() => ({}));
    return { status: response.status, ok: response.ok, body: json };
  }
  return { status: 401, ok: false, body: {} };
}

// Currency _ids accepted on the checkout, from the desk's list of symbols (USDT matches every network).
export async function cpayCurrencyIds(creds) {
  const key = creds.publicKey;
  if (!(currencyCache?.key === key && currencyCache.until > Date.now())) {
    const result = await call(creds, "/api/public/currency?page=1&limit=500");
    const list = result.body?.data?.currencies ?? result.body?.currencies ?? result.body?.data?.entities ?? [];
    if (!result.ok || !Array.isArray(list)) throw new Error(`CPAY : liste des devises indisponible (HTTP ${result.status}).`);
    currencyCache = { key, list, until: Date.now() + 3600_000 };
  }
  const wanted = new Set(creds.currencies);
  const ids = currencyCache.list.filter((currency) => wanted.has(String(currency.name ?? "").toUpperCase())).map((currency) => currency._id ?? currency.id);
  return { ids: ids.filter(Boolean), available: currencyCache.list.length };
}

export async function cpayCreateCheckout({ reference, usdAmount, orderId, returnUrl }) {
  const creds = await credentials();
  const { ids } = await cpayCurrencyIds(creds);
  if (!ids.length) throw new Error("CPAY : aucune des devises configurées (USDT, USDC…) n'est active sur le compte marchand.");
  const price = Number(usdAmount).toFixed(2);
  const result = await call(creds, "/api/public/checkout/sale", {
    method: "POST",
    body: {
      expireTime: 60,
      currencies: ids,
      collectName: false,
      collectEmail: false,
      productName: "Dépôt Fintex Capital",
      description: `Dépôt ${reference}`,
      price,
      fiatCurrency: "USD",
      hideRetry: false,
      metadata: { order_id: orderId, reference },
      linkSite: returnUrl,
    },
  });
  const data = result.body?.data ?? {};
  if (!result.ok || !data.identifier) {
    const message = result.body?.data?.message ?? result.body?.message ?? result.body?.error;
    console.error("cpay_checkout", result.status, message ?? "");
    const reason = typeof message === "string" && message.length < 200 ? ` : ${message}` : "";
    throw new Error(`CPAY a refusé la création du paiement${reason}.`);
  }
  return {
    url: `${creds.pageBase}/checkout/${encodeURIComponent(data.identifier)}`,
    identifier: data.identifier,
    checkoutId: data._id ?? data.id ?? data.identifier,
    amount: Number(data.price ?? price),
    currency: String(data.fiatCurrency ?? "USD").toUpperCase(),
  };
}

// Status of a deposit checkout: SUCCESS when one of its charges is Done, FAILED when every charge ended
// (Expired / Failed) and the checkout itself is older than its lifetime, otherwise PENDING.
export async function cpayStatus({ checkoutId, identifier, createdAt }) {
  const creds = await credentials();
  let checkout = null;
  let id = checkoutId;
  for (const candidate of [...new Set([checkoutId, identifier].filter(Boolean))]) {
    const result = await call(creds, `/api/public/checkout/${encodeURIComponent(candidate)}`);
    if (result.status === 404) continue;
    if (!result.ok) throw new Error(`CPAY indisponible (HTTP ${result.status}).`);
    checkout = result.body?.data ?? {};
    id = candidate;
    break;
  }
  if (!checkout) return { status: "NOT_FOUND" };
  const charges = await call(creds, `/api/public/checkout/${encodeURIComponent(id)}/charge-list?order=DESC`);
  if (!charges.ok) throw new Error(`CPAY indisponible (HTTP ${charges.status}).`);
  const list = charges.body?.data?.entities ?? [];
  const statuses = list.map((charge) => String(charge.systemStatus ?? "").toLowerCase());
  const done = list.find((charge) => String(charge.systemStatus ?? "").toLowerCase() === "done");
  const lifetimeOver = createdAt && Date.now() - Date.parse(createdAt) > 3 * 3600_000;
  const status = done
    ? "SUCCESS"
    : lifetimeOver && statuses.length > 0 && statuses.every((value) => value === "expired" || value === "failed")
      ? "FAILED"
      : "PENDING";
  return {
    status,
    amount: Number(checkout.price),
    currency: String(checkout.fiatCurrency ?? "").toUpperCase(),
    providerRef: done ? String(done.id ?? done._id ?? "") : null,
    method: "crypto",
  };
}

// Read-only credential check for the vault: authentication, then the currency list.
export async function cpayTest(creds) {
  const normalized = {
    publicKey: String(creds.public_key ?? "").trim(),
    privateKey: String(creds.private_key ?? "").trim(),
    currencies: String(creds.currencies || DEFAULT_CURRENCIES)
      .split(/[\s,;]+/)
      .map((name) => name.trim().toUpperCase())
      .filter(Boolean),
  };
  tokenCache = null;
  currencyCache = null;
  await token(normalized, true);
  const { ids, available } = await cpayCurrencyIds(normalized);
  if (!ids.length) return { ok: false, message: `Clés CPAY acceptées, mais aucune des devises ${normalized.currencies.join(", ")} n'est disponible (${available} devises sur le compte).` };
  return { ok: true, message: `Clés CPAY acceptées · ${ids.length} réseaux de paiement actifs (${normalized.currencies.join(", ")}).` };
}
