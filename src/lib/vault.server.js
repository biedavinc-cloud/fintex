// Encrypted PSP credentials (table vault_secrets). AES-256-GCM with the VAULT_KEY Worker secret; the
// provider:field pair is bound as additional data so a ciphertext cannot be moved to another field.
import { decryptSecret, encryptSecret } from "@/lib/crypto.server";
import { query } from "@/lib/db.server";
import { getEnv, requireEnv } from "@/lib/env.server";
import { getVault } from "@/lib/psp-catalog";

export const vaultReady = () => Boolean(getEnv().VAULT_KEY);

const mask = (value) => (value.length <= 4 ? "••••" : `••••${value.slice(-4)}`);

// Moves values deposited in vault_import into the encrypted vault (and deletes the plaintext rows).
let lastImportCheck = 0;
export async function absorbVaultImports() {
  if (!vaultReady() || Date.now() - lastImportCheck < 15_000) return 0;
  lastImportCheck = Date.now();
  const rows = await query("select provider, field, value from vault_import");
  for (const row of rows) {
    const vault = getVault(row.provider);
    const field = vault?.fields.find((f) => f.key === row.field);
    if (field) await saveVaultFields(row.provider, { [row.field]: row.value }, "import");
    await query("delete from vault_import where provider = $1 and field = $2", [row.provider, row.field]);
  }
  if (rows.length) console.log("vault_import", rows.map((r) => `${r.provider}.${r.field}`).join(","));
  return rows.length;
}

export async function vaultStatus() {
  await absorbVaultImports();
  const rows = await query("select provider, field, hint, updated_by, updated_at from vault_secrets");
  return rows.map((row) => ({
    provider: row.provider,
    field: row.field,
    hint: row.hint,
    updated_by: row.updated_by,
    updated_at: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at,
  }));
}

// Vaults whose required fields are all stored (no decryption needed).
export async function configuredVaults() {
  const rows = await query("select provider, field from vault_secrets");
  const byProvider = new Map();
  for (const row of rows) byProvider.set(row.provider, new Set([...(byProvider.get(row.provider) ?? []), row.field]));
  return new Set(
    [...byProvider.entries()]
      .filter(([provider, fields]) => (getVault(provider)?.fields ?? []).filter((f) => f.required).every((f) => fields.has(f.key)))
      .map(([provider]) => provider)
  );
}

export async function saveVaultFields(providerId, values, actorEmail) {
  const vault = getVault(providerId);
  if (!vault) throw new Error("PSP inconnu");
  const key = requireEnv("VAULT_KEY");
  const saved = [];
  for (const field of vault.fields) {
    const raw = values[field.key];
    if (raw === undefined || raw === null) continue;
    const value = String(raw).trim();
    if (!value) continue;
    if (field.options && !field.options.includes(value)) throw new Error(`${field.label} : valeur invalide`);
    if (field.key === "symbol_map") {
      try {
        const parsed = JSON.parse(value);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
      } catch {
        throw new Error(`${field.label} : JSON invalide`);
      }
    }
    if (value.length > (field.max ?? 500)) throw new Error(`${field.label} : valeur trop longue`);
    const { ciphertext, iv } = await encryptSecret(key, value, `${providerId}:${field.key}`);
    await query(
      `insert into vault_secrets (provider, field, ciphertext, iv, hint, updated_by, updated_at)
       values ($1, $2, $3, $4, $5, $6, now())
       on conflict (provider, field) do update set ciphertext = excluded.ciphertext, iv = excluded.iv,
         hint = excluded.hint, updated_by = excluded.updated_by, updated_at = now()`,
      [providerId, field.key, ciphertext, iv, field.secret ? mask(value) : value, actorEmail]
    );
    saved.push(field.key);
  }
  return saved;
}

export async function clearVaultField(providerId, fieldKey) {
  await query("delete from vault_secrets where provider = $1 and field = $2", [providerId, fieldKey]);
}

// Decrypted credentials for server-side PSP calls. Never return this to a browser.
export async function getPspCredentials(providerId) {
  const key = requireEnv("VAULT_KEY");
  await absorbVaultImports();
  const rows = await query("select field, ciphertext, iv from vault_secrets where provider = $1", [providerId]);
  const out = {};
  for (const row of rows) out[row.field] = await decryptSecret(key, row, `${providerId}:${row.field}`);
  return out;
}

// Live connectivity checks against each provider's documented authentication.
export async function testProvider(providerId, settings = {}) {
  const creds = await getPspCredentials(providerId);
  const missing = (getVault(providerId)?.fields ?? []).filter((f) => f.required && !creds[f.key]).map((f) => f.label);
  if (missing.length) return { ok: false, message: `Champs manquants : ${missing.join(", ")}` };

  if (providerId === "paypal") {
    const base = creds.environment === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
    const response = await fetch(`${base}/v1/oauth2/token`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${btoa(`${creds.client_id}:${creds.client_secret}`)}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
    });
    if (!response.ok) return { ok: false, message: `PayPal a refusé les identifiants (HTTP ${response.status}).` };
    if (creds.webhook_id) {
      const { access_token: token } = await response.json();
      const hook = await fetch(`${base}/v1/notifications/webhooks/${encodeURIComponent(creds.webhook_id)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!hook.ok) return { ok: false, message: `Identifiants valides, mais webhook introuvable (HTTP ${hook.status}).` };
    }
    return { ok: true, message: `Authentification PayPal ${creds.environment} réussie.` };
  }

  if (providerId === "twelvedata") {
    const response = await fetch(`https://api.twelvedata.com/quote?symbol=EUR/USD&apikey=${encodeURIComponent(creds.api_key)}`);
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body.status === "error") {
      return { ok: false, message: `Twelve Data : ${body.message || `HTTP ${response.status}`}` };
    }
    return { ok: true, message: `Clé Twelve Data valide · EUR/USD ${body.close} (${body.is_market_open ? "marché ouvert" : "marché fermé"}).` };
  }

  if (providerId === "oanda") {
    try {
      const { testOanda } = await import("@/lib/market-data.server");
      return { ok: true, message: await testOanda(creds) };
    } catch (error) {
      return { ok: false, message: error?.message || "OANDA a refusé le jeton." };
    }
  }

  if (providerId === "capitalcom") {
    try {
      const { testCapital } = await import("@/lib/market-data.server");
      return { ok: true, message: await testCapital(creds) };
    } catch (error) {
      return { ok: false, message: error?.message || "Capital.com a refusé la connexion." };
    }
  }

  if (providerId === "trongrid") {
    const address = settings.usdt_address || "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";
    const response = await fetch(`https://api.trongrid.io/v1/accounts/${encodeURIComponent(address)}`, {
      headers: { "TRON-PRO-API-KEY": creds.api_key, Accept: "application/json" },
    });
    if (response.status === 401 || response.status === 403) return { ok: false, message: "Clé TronGrid refusée." };
    if (!response.ok) return { ok: false, message: `TronGrid indisponible (HTTP ${response.status}).` };
    return { ok: true, message: "Clé TronGrid acceptée." };
  }

  // Korapay: reading an unknown charge answers 404 with a valid key and 401 with a wrong one.
  if (providerId === "korapay") {
    const response = await fetch("https://api.korapay.com/merchant/api/v1/charges/FINTEX-KEY-CHECK-0000", {
      headers: { Authorization: `Bearer ${creds.secret_key}`, Accept: "application/json" },
    });
    if (response.status === 401 || response.status === 403) return { ok: false, message: "Clé secrète Korapay refusée." };
    if (response.status >= 500) return { ok: false, message: `Korapay indisponible (HTTP ${response.status}).` };
    const mode = String(creds.secret_key).startsWith("sk_test") ? "test" : "live";
    return { ok: true, message: `Clé Korapay acceptée (mode ${mode}, encaissement en ${creds.currency || "USD"}).` };
  }

  // Zota: an order-status query for an unknown order is answered "unauthorized" only when the merchant ID or
  // the signature (secret key) is wrong.
  if (providerId === "zota") {
    const base = creds.environment === "live" ? "https://api.zotapay.com" : "https://api.zotapay-sandbox.com";
    const timestamp = String(Math.floor(Date.now() / 1000));
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${creds.merchant_id}FINTEXCHECK0${timestamp}${creds.merchant_secret_key}`));
    const signature = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    const params = new URLSearchParams({ merchantID: creds.merchant_id, merchantOrderID: "FINTEXCHECK", orderID: "0", timestamp, signature });
    const response = await fetch(`${base}/api/v1/query/order-status/?${params}`, { headers: { Accept: "application/json" } });
    const body = await response.json().catch(() => ({}));
    if (response.status === 401 || String(body?.code) === "401") return { ok: false, message: "Zota a refusé le Merchant ID ou la clé secrète." };
    if (response.status >= 500) return { ok: false, message: `Zota indisponible (HTTP ${response.status}).` };
    return { ok: true, message: `Identifiants Zota acceptés (${creds.environment === "live" ? "live" : "sandbox"}, endpoint ${creds.endpoint_id}).` };
  }

  // CPAY: authentication with the key pair, then the merchant's currency list (nothing is created).
  if (providerId === "cpay") {
    try {
      const { cpayTest } = await import("@/lib/cpay.server");
      return await cpayTest(creds);
    } catch (error) {
      return { ok: false, message: error?.message || "CPAY a refusé les clés." };
    }
  }

  // PayUnit and iZiChange expose no read-only credential check in their public docs: the credentials are
  // validated on the first real transaction.
  return { ok: true, message: "Identifiants enregistrés et chiffrés. Ce PSP n'offre pas de test sans transaction." };
}

// Free-form secrets (CRM connectors, AI keys…): encrypted like PSP credentials, under a provider namespace.
// Read them back with getPspCredentials(provider).
export async function storeSecret(provider, field, value, actorEmail) {
  const key = requireEnv("VAULT_KEY");
  const text = String(value ?? "").trim();
  if (!text) return clearVaultField(provider, field);
  if (text.length > 4000) throw new Error("Valeur trop longue");
  const { ciphertext, iv } = await encryptSecret(key, text, `${provider}:${field}`);
  await query(
    `insert into vault_secrets (provider, field, ciphertext, iv, hint, updated_by, updated_at)
     values ($1, $2, $3, $4, $5, $6, now())
     on conflict (provider, field) do update set ciphertext = excluded.ciphertext, iv = excluded.iv,
       hint = excluded.hint, updated_by = excluded.updated_by, updated_at = now()`,
    [provider, field, ciphertext, iv, mask(text), actorEmail]
  );
}
