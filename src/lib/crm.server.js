// CRM synchronisation, outbound side. Every platform event (client, KYC, payment, trade, presence, notes…) is
// written to the crm_outbox table for each connected CRM that subscribes to it, then delivered as a signed
// HTTPS request. Failed deliveries are retried with growing delays (up to ~31 h) by the background sweep, so a
// CRM outage never blocks a client operation and never loses an event. The outbox is also the audit trail of
// what was sent, when, and what the CRM answered.
//
// Connections are CrmConnection records (back-office > CRM). The single webhook configured in the former
// settings form (PlatformSetting.crm_*) keeps working as the connection "legacy".
import { getEnv } from "@/lib/env.server";
import { CRM_EVENTS as EVENTS } from "@/lib/crm/catalog";
import { buildDelivery } from "@/lib/crm/adapters.server";
import { query, queryOne } from "@/lib/db.server";

export const CRM_EVENTS = EVENTS;

const RETRY_SECONDS = [30, 120, 600, 3600, 6 * 3600, 24 * 3600];
const MAX_ATTEMPTS = RETRY_SECONDS.length + 1;

export async function getPlatformSettings(db) {
  const service = db?.asServiceRole ?? db;
  if (!service) {
    const row = await queryOne("select id, data from records where entity = 'PlatformSetting' order by created_date desc limit 1");
    return row ? { id: row.id, ...row.data } : null;
  }
  const result = await service.entities.PlatformSetting.list("-created_date", 1);
  return (Array.isArray(result) ? result : result?.items ?? [])[0] ?? null;
}

const asEvents = (value) =>
  (Array.isArray(value) ? value : String(value ?? "").split(","))
    .map((item) => String(item).trim())
    .filter(Boolean);

// Active connections (records + legacy settings) in one query.
export async function activeConnections() {
  const rows = await query(
    `select id, entity, data from records
      where (entity = 'CrmConnection' and coalesce((data->>'enabled')::boolean, false))
         or (entity = 'PlatformSetting')
      order by created_date desc`
  );
  const out = [];
  let settingsSeen = false;
  for (const row of rows) {
    if (row.entity === "CrmConnection") {
      if (row.data.webhook_url) out.push({ id: row.id, ...row.data });
    } else if (!settingsSeen) {
      settingsSeen = true;
      const settings = row.data;
      if (settings.crm_enabled && settings.crm_webhook_url) {
        out.push({
          id: "legacy",
          name: "Webhook CRM (paramètres)",
          provider: settings.crm_provider === "generic" ? "generic" : settings.crm_provider ?? "generic",
          webhook_url: settings.crm_webhook_url,
          events: asEvents(settings.crm_events),
          auth_mode: "none",
          settings_id: row.id,
        });
      }
    }
  }
  return out;
}

const secretCache = new Map();
export async function connectionSecrets(connectionId) {
  const cached = secretCache.get(connectionId);
  if (cached && cached.at > Date.now() - 60_000) return cached.value;
  let value = {};
  try {
    const { getPspCredentials } = await import("@/lib/vault.server");
    value = await getPspCredentials(`crm:${connectionId}`);
  } catch {
    value = {};
  }
  secretCache.set(connectionId, { at: Date.now(), value });
  return value;
}
export const forgetConnectionSecrets = (connectionId) => secretCache.delete(connectionId);

// Client block attached to every event: the CRM matches its contact on `client.id` (stable) or email.
export async function clientSnapshot(userId) {
  if (!userId) return null;
  const row = await queryOne(
    `select u.id, u.email, u.full_name, u.created_date, u.data as user_data, p.data as profile
       from app_users u left join records p on p.entity = 'ClientProfile' and p.created_by_id = u.id
      where u.id = $1 limit 1`,
    [userId]
  ).catch(() => null);
  if (!row) return null;
  const profile = row.profile ?? {};
  return {
    id: row.id,
    email: row.email,
    name: profile.full_name || row.full_name || "",
    phone: profile.phone ?? "",
    country: profile.country ?? "",
    kyc_status: profile.kyc_status ?? "not_started",
    status: profile.account_status ?? "active",
    company_tag: profile.company_tag ?? "",
    assigned_agent: profile.crm_agent ?? null,
    online: row.user_data?.presence === "online",
    last_seen_at: row.user_data?.last_seen_at ?? null,
    registered_at: row.created_date,
  };
}

function subscribed(connection, event) {
  const events = asEvents(connection.events);
  return !events.length || events.includes(event) || events.includes("*");
}

// Records an event for every subscribed connection and tries to deliver it right away (bounded); what is not
// delivered now is retried by the sweep. `payload.client_id` (or user_id) attaches the client snapshot.
const crmDeliveryOff = () => String(getEnv()?.CRM_DELIVERY ?? "").toLowerCase() === "off";

// Events after which a referred client may become a qualified trader for the partner programme.
const PARTNER_EVENTS = new Set(["kyc.approved", "deposit.completed", "trade.first", "trade.opened", "client.updated"]);

export async function dispatchCrmEvent(_db, event, payload = {}) {
  const referredId = payload.client_id ?? payload.user_id ?? null;
  if (PARTNER_EVENTS.has(event) && referredId) {
    await import("@/lib/partners.server")
      .then(({ evaluateReferral }) => evaluateReferral(referredId, { trigger: event }))
      .catch((error) => console.error("partner_evaluate", event, error?.message ?? error));
  }
  // A local/test server (CRM_DELIVERY=off in .dev.vars) shares the database but must never feed real CRMs.
  if (crmDeliveryOff()) return false;
  try {
    const connections = (await activeConnections()).filter((connection) => subscribed(connection, event));
    if (!connections.length) return false;

    const clientId = payload.client_id ?? payload.user_id ?? payload.client?.id ?? null;
    const snapshot = clientId ? await clientSnapshot(clientId) : null;
    const { client_id: _a, user_id: _b, ...rest } = payload;
    const data = { ...rest, client: { ...(snapshot ?? {}), ...(payload.client ?? {}) } };
    if (!snapshot && !payload.client) delete data.client;

    const eventId = `evt_${crypto.randomUUID().replace(/-/g, "")}`;
    const occurredAt = new Date().toISOString();
    const targets = connections.filter((connection) => !connection.company_tag || connection.company_tag === snapshot?.company_tag);
    if (!targets.length) return false;

    const rows = [];
    for (const connection of targets) {
      const envelope = {
        id: eventId,
        type: event,
        api_version: "2026-12",
        source: "fintex-capital",
        occurred_at: occurredAt,
        company: connection.company || "Fintex Capital",
        data,
      };
      const row = await queryOne(
        `insert into crm_outbox (connection_id, event, event_id, payload) values ($1, $2, $3, $4)
         on conflict (connection_id, event_id) do nothing returning id`,
        [connection.id, event, eventId, JSON.stringify(envelope)]
      );
      if (row) rows.push({ id: row.id, connection, envelope });
    }
    // Immediate delivery for the first two connections; the sweep handles the rest within seconds.
    const results = await Promise.all(rows.slice(0, 2).map((row) => deliver(row.id, row.connection, row.envelope, 0)));
    return results.some(Boolean) || rows.length > 2;
  } catch (error) {
    console.error("crm_dispatch_failed", event, error?.message ?? error);
    return false;
  }
}

async function deliver(outboxId, connection, envelope, attempts) {
  let status = null;
  let error = null;
  try {
    const secrets = await connectionSecrets(connection.id);
    const request = await buildDelivery(connection, envelope, secrets);
    const response = await fetch(request.url, {
      method: "POST",
      headers: request.headers,
      body: request.body,
      signal: AbortSignal.timeout(8000),
    });
    status = response.status;
    if (!response.ok) error = (await response.text().catch(() => "")).slice(0, 300) || `HTTP ${response.status}`;
  } catch (caught) {
    error = String(caught?.message ?? caught).slice(0, 300);
  }
  const ok = status !== null && status >= 200 && status < 300;
  const attempt = attempts + 1;
  // 4xx other than 408/429 means the CRM refuses the request itself: retrying will not help.
  const permanent = status !== null && status >= 400 && status < 500 && ![408, 409, 425, 429].includes(status);
  const failed = !ok && (permanent || attempt >= MAX_ATTEMPTS);
  await query(
    `update crm_outbox set attempts = $2, status = $3, last_status = $4, last_error = $5,
        delivered_at = case when $3 = 'delivered' then now() else delivered_at end,
        next_attempt_at = now() + make_interval(secs => $6)
      where id = $1`,
    [outboxId, attempt, ok ? "delivered" : failed ? "failed" : "pending", status ? String(status) : "réseau", ok ? null : error, RETRY_SECONDS[Math.min(attempt - 1, RETRY_SECONDS.length - 1)]]
  ).catch(() => null);
  if (connection.id === "legacy" && connection.settings_id) {
    await query(
      `update records set data = data || jsonb_build_object('crm_last_at', now()::text, 'crm_last_status', $2::text) where id = $1`,
      [connection.settings_id, ok ? `OK ${status}` : `Erreur ${status ?? "réseau"}`]
    ).catch(() => null);
  } else {
    await query(
      `update records set data = data || jsonb_build_object('last_delivery_at', now()::text, 'last_delivery_status', $2::text) where id = $1 and entity = 'CrmConnection'`,
      [connection.id, ok ? `OK ${status}` : `Erreur ${status ?? "réseau"}`]
    ).catch(() => null);
  }
  return ok;
}

// Background retries (called by the sweep): due deliveries, a bounded number per run.
export async function flushCrmOutbox({ limit = 8 } = {}) {
  if (crmDeliveryOff()) return 0;
  const due = await query(
    `update crm_outbox set next_attempt_at = now() + interval '2 minutes'
      where id in (select id from crm_outbox where status = 'pending' and next_attempt_at <= now() order by id limit $1 for update skip locked)
      returning id, connection_id, payload, attempts`,
    [limit]
  ).catch(() => []);
  if (!due.length) return { delivered: 0, pending: 0 };
  const connections = new Map((await activeConnections()).map((connection) => [connection.id, connection]));
  let delivered = 0;
  for (const row of due) {
    const connection = connections.get(row.connection_id);
    if (!connection) {
      await query("update crm_outbox set status = 'cancelled', last_error = 'Connexion désactivée' where id = $1", [row.id]).catch(() => null);
      continue;
    }
    if (await deliver(row.id, connection, row.payload, row.attempts)) delivered += 1;
  }
  return { delivered, pending: due.length - delivered };
}

// Replays one delivery now (back-office "Renvoyer"), whatever its state.
export async function redeliver(outboxId) {
  const row = await queryOne("select id, connection_id, payload, attempts from crm_outbox where id = $1", [outboxId]);
  if (!row) throw new Error("Événement introuvable");
  const connection = (await activeConnections()).find((item) => item.id === row.connection_id);
  if (!connection) throw new Error("Cette connexion est désactivée.");
  await query("update crm_outbox set status = 'pending' where id = $1", [row.id]);
  return deliver(row.id, connection, row.payload, Math.min(row.attempts, MAX_ATTEMPTS - 2));
}

// Test event to one connection (back-office): the CRM's real answer is returned, nothing is simulated.
export async function sendTestEvent(connection) {
  const envelope = {
    id: `evt_test_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`,
    type: "connection.test",
    api_version: "2026-12",
    source: "fintex-capital",
    occurred_at: new Date().toISOString(),
    company: connection.company || "Fintex Capital",
    data: { message: "Test de connexion Fintex Capital", test: true },
  };
  const row = await queryOne(
    "insert into crm_outbox (connection_id, event, event_id, payload) values ($1, 'connection.test', $2, $3) returning id",
    [connection.id, envelope.id, JSON.stringify(envelope)]
  );
  const ok = await deliver(row.id, { ...connection, id: connection.id }, envelope, MAX_ATTEMPTS - 1);
  const result = await queryOne("select last_status, last_error from crm_outbox where id = $1", [row.id]);
  return { ok, status: result?.last_status ?? null, error: result?.last_error ?? null };
}

// ---- Presence ------------------------------------------------------------------------------------------

// Traders seen in the last 5 minutes are online; the sweep marks the others offline and tells the CRM.
export async function sweepPresence() {
  const gone = await query(
    `update app_users set data = data || '{"presence":"offline"}'::jsonb
      where role = 'user' and data->>'presence' = 'online'
        and coalesce((data->>'last_seen_at')::timestamptz, 'epoch') < now() - interval '5 minutes'
      returning id`
  ).catch(() => []);
  for (const row of gone.slice(0, 5)) await dispatchCrmEvent(null, "client.offline", { client_id: row.id });
  return gone.length;
}

export async function touchPresence(row) {
  if (!row?.id || row.role !== "user") return;
  const last = Date.parse(row.data?.last_seen_at ?? 0) || 0;
  if (Date.now() - last < 60_000 && row.data?.presence === "online") return;
  await query(
    `update app_users set data = coalesce(data, '{}'::jsonb) || jsonb_build_object('last_seen_at', now()::text, 'presence', 'online') where id = $1`,
    [row.id]
  );
  if (row.data?.presence !== "online") await dispatchCrmEvent(null, "client.online", { client_id: row.id });
}
