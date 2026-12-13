// Inbound CRM API: /api/crm/v1/… (REST) and /api/crm/v1/webhook/<connection> (signed commands).
//
// Authentication: `Authorization: Bearer fxc_<key id>_<secret>` — a key created in back-office > CRM, shown once,
// stored as a SHA-256 hash. Each key has a role (agent / manager / admin) that sets its scopes. The agent acting
// in the CRM can be named with `X-CRM-Agent` (recorded in the audit trail). POST requests accept an
// `Idempotency-Key` header: a replay returns the first answer instead of acting twice.
// Every call is logged in crm_api_log (connection, agent, path, status, outcome).
import { COMMANDS, CrmError, roleScopes } from "@/lib/crm/commands.server";
import { verifyInbound } from "@/lib/crm/adapters.server";
import { connectionSecrets } from "@/lib/crm.server";
import { query, queryOne } from "@/lib/db.server";
import { translate } from "@/i18n/core";

const PREFIX = "/api/crm/v1";
const RATE_PER_MINUTE = 600;

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

const json = (status, body, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra } });

async function authenticate(request) {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(fxc_([a-z0-9]{8,24})_[A-Za-z0-9]{24,80})$/.exec(header.trim());
  if (!match) throw new CrmError(401, "unauthorized", "Clé API manquante ou invalide (Authorization: Bearer fxc_…).");
  const [, token, keyId] = match;
  const row = await queryOne(
    `select id, data from records where entity = 'CrmConnection' and data->'api_keys' @> $1::jsonb limit 1`,
    [JSON.stringify([{ id: keyId }])]
  );
  const key = row?.data?.api_keys?.find((item) => item.id === keyId);
  if (!row || !key || key.revoked || key.hash !== (await sha256Hex(token))) throw new CrmError(401, "unauthorized", "Clé API invalide ou révoquée.");
  if (!row.data.enabled) throw new CrmError(403, "connection_disabled", "Cette connexion CRM est désactivée.");
  if (key.expires_at && Date.parse(key.expires_at) < Date.now()) throw new CrmError(401, "key_expired", "Clé API expirée.");
  const connection = { id: row.id, ...row.data };
  const allowedIps = (connection.allowed_ips ?? "").split(",").map((ip) => ip.trim()).filter(Boolean);
  const ip = request.headers.get("cf-connecting-ip") ?? "";
  if (allowedIps.length && !allowedIps.includes(ip)) throw new CrmError(403, "ip_not_allowed", "Adresse IP non autorisée pour cette clé.");
  // last_used_at, at most once a minute.
  if (!key.last_used_at || Date.now() - Date.parse(key.last_used_at) > 60_000) {
    await query(
      `update records set data = jsonb_set(data, '{api_keys}', (select jsonb_agg(case when k->>'id' = $2 then k || jsonb_build_object('last_used_at', now()::text) else k end) from jsonb_array_elements(data->'api_keys') k)) where id = $1`,
      [row.id, keyId]
    ).catch(() => null);
  }
  return { connection, role: key.role, scopes: key.scopes?.length ? key.scopes : roleScopes(key.role), keyId };
}

// Method + path → command and its input.
function route(method, path, url) {
  const parts = path.slice(PREFIX.length).split("/").filter(Boolean).map(decodeURIComponent);
  const queryInput = Object.fromEntries(url.searchParams.entries());
  const [a, b, c] = parts;
  if (method === "GET") {
    if (a === "me") return ["whoami", queryInput];
    if (a === "clients" && !b) return ["clients.list", queryInput];
    if (a === "clients" && b && !c) return ["clients.get", { ...queryInput, client_id: b }];
    if (a === "clients" && b && c && ["accounts", "positions", "transactions", "payments", "kyc", "activity"].includes(c)) return [`clients.${c}`, { ...queryInput, client_id: b }];
    if (a === "tasks" && !b) return ["tasks.list", queryInput];
    if (a === "presence") return ["presence.list", queryInput];
    if (a === "events") return ["events.list", queryInput];
    if (a === "requests" && b) return ["requests.get", { request_id: b }];
  }
  if (method === "POST" || method === "PATCH") {
    if (a === "commands" && !b) return ["__command", null];
    if (a === "clients" && b && c) {
      const map = { notes: "notes.create", tasks: "tasks.create", messages: "messages.send", calls: "calls.log", assign: "clients.assign", accounts: "accounts.create", status: "clients.status", credit: "accounts.credit", account: "accounts.update" };
      if (map[c]) return [map[c], { client_id: b }];
    }
    if (a === "tasks" && b) return ["tasks.update", { task_id: b }];
    if (a === "kyc" && b && c === "review") return ["kyc.review", { doc_id: b }];
    if (a === "payments" && b && c === "review") return ["payments.review", { order_id: b }];
  }
  return [null, null];
}

async function logCall(entry) {
  await query(
    `insert into crm_api_log (connection_id, agent, method, path, status, action, target, ip, error, idempotency_key, response)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     on conflict do nothing`,
    [
      entry.connection_id ?? null,
      entry.agent ?? null,
      entry.method,
      entry.path.slice(0, 300),
      entry.status,
      entry.action ?? null,
      entry.target ?? null,
      entry.ip ?? null,
      entry.error ?? null,
      entry.idempotency_key ?? null,
      entry.response ? JSON.stringify(entry.response) : null,
    ]
  ).catch((error) => console.error("crm_api_log", error?.message ?? error));
}

async function run(ctx, action, input) {
  const command = COMMANDS[action];
  if (!command) throw new CrmError(404, "unknown_action", `Action inconnue : ${action}`);
  const result = await command(ctx, input ?? {});
  return { status: result.status ?? 200, body: { ok: true, action, ...result, status: undefined } };
}

// Error messages are written in French in the code and returned in English unless the CRM asks for French
// (Accept-Language: fr).
const errorBody = (error, lang = "en") => ({ ok: false, error: { code: error.code ?? "error", message: translate(error.message, lang), ...(error.extra ?? {}) } });

function asCrmError(error) {
  if (error instanceof CrmError) return error;
  const status = error?.status && error.status >= 400 && error.status < 500 ? error.status : 422;
  // Platform business rules (already processed, insufficient balance…) come back as 409/422 with their message.
  return new CrmError(status === 422 && !error?.status ? 422 : status, status === 409 ? "conflict" : "rejected", error?.message ?? "Opération refusée");
}

export async function handleCrmApi(request) {
  const lang = /^fr/i.test(request.headers.get("accept-language") ?? "") ? "fr" : "en";
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();
  const ip = request.headers.get("cf-connecting-ip") ?? null;
  const agent = (request.headers.get("x-crm-agent") ?? "").slice(0, 120) || null;

  // ---- Signed webhook commands ------------------------------------------------------------------------
  const hook = /^\/api\/crm\/v1\/webhook\/([A-Za-z0-9-]{8,64})$/.exec(path);
  if (hook) {
    if (method !== "POST") return json(405, errorBody(new CrmError(405, "method", "POST uniquement"), lang));
    const raw = await request.text();
    const row = await queryOne("select id, data from records where id = $1 and entity = 'CrmConnection'", [hook[1]]);
    const secrets = row ? await connectionSecrets(row.id) : {};
    if (!row || !row.data.enabled || !(await verifyInbound(request, raw, secrets.inbound_secret))) {
      await logCall({ connection_id: row?.id, method, path, status: 401, ip, error: "signature" });
      return json(401, errorBody(new CrmError(401, "bad_signature", "Signature invalide ou expirée."), lang));
    }
    let payload;
    try {
      payload = JSON.parse(raw);
    } catch {
      return json(400, errorBody(new CrmError(400, "bad_json", "JSON invalide"), lang));
    }
    const ctx = { connection: { id: row.id, ...row.data }, role: "webhook", scopes: row.data.webhook_scopes?.length ? row.data.webhook_scopes : roleScopes(row.data.webhook_role ?? "agent"), agent: payload.agent ?? agent };
    const commands = (Array.isArray(payload) ? payload : [payload]).slice(0, 20);
    const results = [];
    for (const item of commands) {
      try {
        const out = await run(ctx, String(item.action ?? ""), item.input ?? {});
        results.push(out.body);
        await logCall({ connection_id: row.id, agent: ctx.agent, method, path, status: out.status, action: item.action, ip });
      } catch (error) {
        const crmError = asCrmError(error);
        results.push({ action: item.action, ...errorBody(crmError, lang) });
        await logCall({ connection_id: row.id, agent: ctx.agent, method, path, status: crmError.status, action: item.action, ip, error: crmError.message });
      }
    }
    return json(200, Array.isArray(payload) ? { ok: true, results } : results[0]);
  }

  // ---- REST ----------------------------------------------------------------------------------------------
  let ctx = null;
  let action = null;
  const idempotencyKey = method !== "GET" ? (request.headers.get("idempotency-key") ?? "").slice(0, 120) || null : null;
  try {
    ctx = { ...(await authenticate(request)), agent };
    const recent = await queryOne("select count(*)::int as n from crm_api_log where connection_id = $1 and created_at > now() - interval '1 minute'", [ctx.connection.id]);
    if ((recent?.n ?? 0) > RATE_PER_MINUTE) throw new CrmError(429, "rate_limited", "Trop de requêtes : réessayez dans une minute.");

    if (idempotencyKey) {
      const previous = await queryOne("select status, response from crm_api_log where connection_id = $1 and idempotency_key = $2", [ctx.connection.id, idempotencyKey]);
      if (previous?.response) return json(previous.status, previous.response, { "Idempotent-Replay": "true" });
    }

    let input;
    [action, input] = route(method, path, url);
    if (!action) throw new CrmError(404, "not_found", "Route inconnue. Voir GET /api/crm/v1/me et la documentation dans le back-office.");
    if (method !== "GET") {
      const raw = await request.text();
      let body = {};
      if (raw) {
        try {
          body = JSON.parse(raw);
        } catch {
          throw new CrmError(400, "bad_json", "JSON invalide");
        }
      }
      if (action === "__command") {
        action = String(body.action ?? "");
        input = body.input ?? {};
      } else {
        input = { ...body, ...input };
      }
    }
    const out = await run(ctx, action, input);
    await logCall({ connection_id: ctx.connection.id, agent, method, path, status: out.status, action, target: input?.client_id ?? input?.order_id ?? input?.doc_id ?? null, ip, idempotency_key: idempotencyKey, response: idempotencyKey ? out.body : null });
    return json(out.status, out.body);
  } catch (error) {
    const crmError = asCrmError(error);
    if (crmError.status >= 500 || !(error instanceof CrmError || error?.status)) console.error("crm_api_error", action, error?.message ?? error);
    await logCall({ connection_id: ctx?.connection?.id, agent, method, path, status: crmError.status, action, ip, error: crmError.message });
    return json(crmError.status, errorBody(crmError, lang));
  }
}
