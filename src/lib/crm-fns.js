// Back-office: CRM connectors (connections, secrets, API keys, outbox, API journal, CRM requests awaiting
// confirmation, WhatsApp Business) and email marketing campaigns.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { CRM_EVENTS, CRM_PROVIDERS, CRM_ROLES } from "@/lib/crm/catalog";

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);

function assertStaff(context, roles = null) {
  if (context.user?.role !== "admin") throw Object.assign(new Error("Accès réservé aux administrateurs"), { status: 403 });
  const staffRole = context.user.staff_role ?? "admin";
  if (roles && staffRole !== "super_admin" && !roles.includes(staffRole)) {
    throw Object.assign(new Error("Votre rôle ne permet pas cette action"), { status: 403 });
  }
}
const DESK = ["admin"];

const randomToken = (length) => {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return [...bytes].map((byte) => alphabet[byte % alphabet.length]).join("");
};
const sha256Hex = async (text) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");

const connectionView = (row) => ({
  id: row.id,
  name: row.name,
  provider: row.provider,
  company: row.company ?? "",
  company_tag: row.company_tag ?? "",
  enabled: Boolean(row.enabled),
  webhook_url: row.webhook_url ?? "",
  events: row.events ?? [],
  auth_mode: row.auth_mode ?? "none",
  auth_header: row.auth_header ?? "",
  payload_format: row.payload_format ?? "envelope",
  finance_mode: row.finance_mode ?? "desk_confirm",
  allowed_ips: row.allowed_ips ?? "",
  webhook_role: row.webhook_role ?? "agent",
  api_keys: (row.api_keys ?? []).map(({ hash: _hash, ...key }) => key),
  last_delivery_at: row.last_delivery_at ?? null,
  last_delivery_status: row.last_delivery_status ?? null,
  created_date: row.created_date,
});

export const crmOverview = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    assertStaff(context);
    const { query } = await import("@/lib/db.server");
    const { getPspCredentials } = await import("@/lib/vault.server");
    const service = context.getDb().asServiceRole;
    const [connections, stats, approvals, whatsapp] = await Promise.all([
      service.entities.CrmConnection.list("-created_date", 50),
      query(
        `select connection_id, status, count(*)::int as n, max(created_at) as last_at from crm_outbox
          where created_at > now() - interval '7 days' group by connection_id, status`
      ),
      service.entities.CrmApproval.filter({ status: "pending" }, { sort: "-created_date", limit: 100 }),
      getPspCredentials("whatsapp").catch(() => ({})),
    ]);
    return {
      connections: asList(connections).map(connectionView),
      stats,
      pendingApprovals: asList(approvals).length,
      whatsapp: { configured: Boolean(whatsapp.phone_number_id && whatsapp.access_token), phone_number_id: whatsapp.phone_number_id ?? "" },
      providers: CRM_PROVIDERS,
      events: CRM_EVENTS,
      roles: CRM_ROLES,
    };
  });

const connectionSchema = z.object({
  id: z.string().max(64).optional(),
  name: z.string().trim().min(2).max(80),
  provider: z.enum(CRM_PROVIDERS.map((provider) => provider.id)),
  company: z.string().trim().max(120).optional(),
  company_tag: z.string().trim().max(40).regex(/^[a-z0-9_-]*$/i, "lettres, chiffres, - et _").optional(),
  enabled: z.boolean(),
  webhook_url: z
    .string()
    .trim()
    .max(500)
    .refine((value) => !value || /^https:\/\//.test(value), "URL https:// obligatoire")
    .optional(),
  events: z.array(z.string().max(60)).max(60).optional(),
  auth_mode: z.enum(["none", "bearer", "header"]).default("none"),
  auth_header: z.string().trim().max(60).regex(/^[A-Za-z0-9-]*$/).optional(),
  auth_token: z.string().max(2000).optional(),
  payload_format: z.enum(["envelope", "flat"]).default("envelope"),
  finance_mode: z.enum(["desk_confirm", "direct"]).default("desk_confirm"),
  allowed_ips: z.string().max(400).optional(),
  webhook_role: z.enum(Object.keys(CRM_ROLES)).default("agent"),
});

export const crmSaveConnection = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(connectionSchema)
  .handler(async ({ data, context }) => {
    assertStaff(context, DESK);
    const { storeSecret } = await import("@/lib/vault.server");
    const { audit } = await import("@/lib/db.server");
    const { forgetConnectionSecrets } = await import("@/lib/crm.server");
    const service = context.getDb().asServiceRole;
    const { id, auth_token, ...fields } = data;
    const events = (fields.events ?? []).filter((event) => CRM_EVENTS.includes(event));
    // "Direct" execution of financial / KYC actions from the CRM is a super-admin decision.
    if (fields.finance_mode === "direct" && context.user.staff_role !== "super_admin") {
      throw new Error("Seul un super administrateur peut autoriser l'exécution directe des actions sensibles depuis le CRM.");
    }
    let record;
    let secrets = null;
    if (id) {
      record = await service.entities.CrmConnection.update(id, { ...fields, events });
    } else {
      record = await service.entities.CrmConnection.create({ ...fields, events, api_keys: [], created_by_email: context.user.email });
      secrets = { signing_secret: `whsec_${randomToken(40)}`, inbound_secret: `whin_${randomToken(40)}` };
      await storeSecret(`crm:${record.id}`, "signing_secret", secrets.signing_secret, context.user.email);
      await storeSecret(`crm:${record.id}`, "inbound_secret", secrets.inbound_secret, context.user.email);
    }
    if (auth_token !== undefined && auth_token !== "") await storeSecret(`crm:${record.id}`, "auth_token", auth_token, context.user.email);
    forgetConnectionSecrets(record.id);
    await audit(context.user, id ? "crm.connection.updated" : "crm.connection.created", record.id, { provider: fields.provider, enabled: fields.enabled, finance_mode: fields.finance_mode });
    return { connection: connectionView(record), secrets };
  });

export const crmRotateSecret = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().min(1).max(64), which: z.enum(["signing_secret", "inbound_secret"]) }))
  .handler(async ({ data, context }) => {
    assertStaff(context, DESK);
    const { storeSecret } = await import("@/lib/vault.server");
    const { audit } = await import("@/lib/db.server");
    const { forgetConnectionSecrets } = await import("@/lib/crm.server");
    await context.getDb().asServiceRole.entities.CrmConnection.get(data.id);
    const value = `${data.which === "signing_secret" ? "whsec" : "whin"}_${randomToken(40)}`;
    await storeSecret(`crm:${data.id}`, data.which, value, context.user.email);
    forgetConnectionSecrets(data.id);
    await audit(context.user, "crm.secret.rotated", data.id, { which: data.which });
    return { value };
  });

export const crmCreateApiKey = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().min(1).max(64), role: z.enum(Object.keys(CRM_ROLES)), label: z.string().trim().min(1).max(60), expires_days: z.number().int().min(0).max(730).default(0) }))
  .handler(async ({ data, context }) => {
    assertStaff(context, DESK);
    const { audit } = await import("@/lib/db.server");
    if (data.role === "admin" && context.user.staff_role !== "super_admin") throw new Error("Seul un super administrateur peut créer une clé Administrateur CRM.");
    const service = context.getDb().asServiceRole;
    const connection = await service.entities.CrmConnection.get(data.id);
    const keyId = randomToken(12).toLowerCase().replace(/[^a-z0-9]/g, "x");
    const token = `fxc_${keyId}_${randomToken(40)}`;
    const key = {
      id: keyId,
      label: data.label,
      role: data.role,
      scopes: CRM_ROLES[data.role].scopes,
      hash: await sha256Hex(token),
      prefix: `fxc_${keyId}_${token.slice(-4)}`,
      created_at: new Date().toISOString(),
      created_by: context.user.email,
      expires_at: data.expires_days ? new Date(Date.now() + data.expires_days * 86400_000).toISOString() : null,
      revoked: false,
    };
    await service.entities.CrmConnection.update(connection.id, { api_keys: [...(connection.api_keys ?? []), key] });
    await audit(context.user, "crm.key.created", connection.id, { key: keyId, role: data.role });
    return { token, key: { ...key, hash: undefined } };
  });

export const crmRevokeApiKey = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().min(1).max(64), keyId: z.string().min(1).max(40) }))
  .handler(async ({ data, context }) => {
    assertStaff(context, DESK);
    const { audit } = await import("@/lib/db.server");
    const service = context.getDb().asServiceRole;
    const connection = await service.entities.CrmConnection.get(data.id);
    const keys = (connection.api_keys ?? []).map((key) => (key.id === data.keyId ? { ...key, revoked: true, revoked_at: new Date().toISOString() } : key));
    await service.entities.CrmConnection.update(connection.id, { api_keys: keys });
    await audit(context.user, "crm.key.revoked", connection.id, { key: data.keyId });
    return { ok: true };
  });

// Deletes a connection: its API keys stop working at once, its secrets are erased from the vault, events not yet
// sent are cancelled and pending CRM requests are refused. Delivery and API logs are kept for the audit trail.
export const crmDeleteConnection = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().min(1).max(64) }))
  .handler(async ({ data, context }) => {
    assertStaff(context, DESK);
    if (context.user.staff_role !== "super_admin") throw new Error("Seul un super administrateur peut supprimer une connexion CRM.");
    const { audit, query } = await import("@/lib/db.server");
    const { forgetConnectionSecrets } = await import("@/lib/crm.server");
    const service = context.getDb().asServiceRole;
    const connection = await service.entities.CrmConnection.get(data.id);
    const pending = asList(await service.entities.CrmApproval.filter({ connection_id: connection.id, status: "pending" }, { limit: 500 }));
    for (const approval of pending) {
      await service.entities.CrmApproval.update(approval.id, { status: "declined", resolved_by: context.user.email, resolved_at: new Date().toISOString(), resolution_note: "Connexion CRM supprimée" });
    }
    await query("update crm_outbox set status = 'cancelled' where connection_id = $1 and status = 'pending'", [connection.id]);
    await query("delete from vault_secrets where provider = $1", [`crm:${connection.id}`]);
    await service.entities.CrmConnection.delete(connection.id);
    forgetConnectionSecrets(connection.id);
    await audit(context.user, "crm.connection.deleted", connection.id, {
      name: connection.name,
      provider: connection.provider,
      api_keys: (connection.api_keys ?? []).length,
      approvals_refused: pending.length,
    });
    return { ok: true };
  });

export const crmTestConnection = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().min(1).max(64) }))
  .handler(async ({ data, context }) => {
    assertStaff(context, DESK);
    const { sendTestEvent } = await import("@/lib/crm.server");
    const connection = await context.getDb().asServiceRole.entities.CrmConnection.get(data.id);
    if (!connection.webhook_url) throw new Error("Renseignez l'URL de webhook du CRM.");
    return sendTestEvent({ ...connection, id: connection.id });
  });

export const crmOutbox = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(z.object({ connectionId: z.string().max(64).optional(), status: z.enum(["pending", "delivered", "failed", "cancelled"]).optional() }))
  .handler(async ({ data, context }) => {
    assertStaff(context);
    const { query } = await import("@/lib/db.server");
    const params = [];
    const where = ["true"];
    if (data.connectionId) where.push(`connection_id = $${params.push(data.connectionId)}`);
    if (data.status) where.push(`status = $${params.push(data.status)}`);
    return query(
      `select id, connection_id, event, event_id, status, attempts, last_status, last_error, created_at, delivered_at, next_attempt_at,
              payload->'data'->'client'->>'email' as client_email
         from crm_outbox where ${where.join(" and ")} order by id desc limit 200`,
      params
    );
  });

export const crmRedeliver = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.number().int().positive() }))
  .handler(async ({ data, context }) => {
    assertStaff(context, DESK);
    const { redeliver } = await import("@/lib/crm.server");
    return { ok: await redeliver(data.id) };
  });

export const crmApiLog = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(z.object({ connectionId: z.string().max(64).optional() }))
  .handler(async ({ data, context }) => {
    assertStaff(context);
    const { query } = await import("@/lib/db.server");
    return query(
      `select id, connection_id, agent, method, path, status, action, target, ip, error, created_at from crm_api_log
        ${data.connectionId ? "where connection_id = $1" : ""} order by id desc limit 200`,
      data.connectionId ? [data.connectionId] : []
    );
  });

export const crmListApprovals = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    assertStaff(context);
    const { queryOne } = await import("@/lib/db.server");
    const service = context.getDb().asServiceRole;
    const rows = asList(await service.entities.CrmApproval.list("-created_date", 100));
    const emails = new Map();
    for (const row of rows) {
      if (!emails.has(row.client_id)) emails.set(row.client_id, (await queryOne("select email from app_users where id = $1", [row.client_id]))?.email ?? "—");
    }
    return rows.map((row) => ({ ...row, client_email: emails.get(row.client_id) }));
  });

export const crmResolveApproval = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().min(1).max(64), decision: z.enum(["confirm", "decline"]), note: z.string().max(300).optional() }))
  .handler(async ({ data, context }) => {
    assertStaff(context);
    const { resolveApproval } = await import("@/lib/crm/commands.server");
    return resolveApproval(data.id, context.user, data.decision, data.note ?? "");
  });

// WhatsApp Business (Cloud API): agents can message traders from the CRM. The token is checked against Meta.
export const crmSaveWhatsapp = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ phone_number_id: z.string().trim().regex(/^\d{6,30}$/), access_token: z.string().trim().min(20).max(2000) }))
  .handler(async ({ data, context }) => {
    assertStaff(context, DESK);
    const response = await fetch(`https://graph.facebook.com/v21.0/${data.phone_number_id}?fields=display_phone_number,verified_name`, {
      headers: { Authorization: `Bearer ${data.access_token}` },
      signal: AbortSignal.timeout(10000),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body?.error?.message ?? `Meta a refusé ces identifiants (HTTP ${response.status}).`);
    const { storeSecret } = await import("@/lib/vault.server");
    const { audit } = await import("@/lib/db.server");
    await storeSecret("whatsapp", "phone_number_id", data.phone_number_id, context.user.email);
    await storeSecret("whatsapp", "access_token", data.access_token, context.user.email);
    await audit(context.user, "crm.whatsapp.connected", data.phone_number_id, {});
    return { display_phone_number: body.display_phone_number ?? "", verified_name: body.verified_name ?? "" };
  });

// ---- Email marketing ------------------------------------------------------------------------------------

const campaignSchema = z.object({
  id: z.string().max(64).optional(),
  name: z.string().trim().min(2).max(120),
  segment: z.enum(["all", "funded", "unfunded", "demo", "kyc_pending", "inactive"]),
  lang: z.enum(["en", "fr"]).default("en"),
  subject: z.string().trim().min(2).max(160),
  preheader: z.string().trim().max(200).optional(),
  eyebrow: z.string().trim().max(40).optional(),
  title: z.string().trim().max(160).optional(),
  body: z.string().trim().min(10).max(8000),
  highlight_label: z.string().trim().max(60).optional(),
  highlight_value: z.string().trim().max(40).optional(),
  highlight_hint: z.string().trim().max(120).optional(),
  cta_label: z.string().trim().max(60).optional(),
  cta_url: z.string().trim().url().max(500).optional().or(z.literal("")),
});

export const marketingOverview = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    assertStaff(context);
    const { SEGMENTS, segmentSize } = await import("@/lib/marketing.server");
    const { emailEnabled } = await import("@/lib/email.server");
    const service = context.getDb().asServiceRole;
    const [campaigns, ...sizes] = await Promise.all([
      service.entities.EmailCampaign.list("-created_date", 100),
      ...Object.keys(SEGMENTS).map((key) => segmentSize(key)),
    ]);
    return {
      emailEnabled: emailEnabled(),
      campaigns: asList(campaigns),
      segments: Object.entries(SEGMENTS).map(([key, value], index) => ({ key, label: value.label, size: sizes[index] })),
    };
  });

export const marketingSaveCampaign = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(campaignSchema)
  .handler(async ({ data, context }) => {
    assertStaff(context, DESK);
    const service = context.getDb().asServiceRole;
    const { id, ...fields } = data;
    if (id) {
      const current = await service.entities.EmailCampaign.get(id);
      if (current.status !== "draft") throw new Error("Une campagne envoyée ne se modifie plus : dupliquez-la.");
      return service.entities.EmailCampaign.update(id, fields);
    }
    return service.entities.EmailCampaign.create({ ...fields, status: "draft", sent_count: 0, failed_count: 0, created_by_email: context.user.email });
  });

export const marketingPreview = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(campaignSchema)
  .handler(async ({ data, context }) => {
    assertStaff(context);
    const { renderEmail } = await import("@/lib/email.server");
    const { campaignMessage } = await import("@/lib/marketing.server");
    const message = campaignMessage(data, { email: context.user.email, full_name: context.user.full_name ?? "Alex Martin" }, "https://fintexcapital.vip/api/unsubscribe");
    return renderEmail(message);
  });

export const marketingSendTest = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(campaignSchema)
  .handler(async ({ data, context }) => {
    assertStaff(context, DESK);
    const { emailEnabled, sendEmail, unsubscribeUrl } = await import("@/lib/email.server");
    const { campaignMessage } = await import("@/lib/marketing.server");
    if (!emailEnabled()) throw new Error("L'envoi d'e-mails n'est pas configuré (binding EMAIL ou RESEND_API_KEY, et MAIL_FROM).");
    const ok = await sendEmail(
      campaignMessage({ ...data, subject: `[TEST] ${data.subject}` }, { email: context.user.email, full_name: context.user.full_name ?? "" }, await unsubscribeUrl(context.user.id))
    );
    if (!ok) throw new Error("Le fournisseur d'e-mail a refusé l'envoi.");
    return { to: context.user.email };
  });

export const marketingLaunch = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().min(1).max(64), action: z.enum(["send", "pause", "cancel"]) }))
  .handler(async ({ data, context }) => {
    assertStaff(context, DESK);
    const { emailEnabled } = await import("@/lib/email.server");
    const { audit } = await import("@/lib/db.server");
    const service = context.getDb().asServiceRole;
    const campaign = await service.entities.EmailCampaign.get(data.id);
    if (data.action === "send") {
      if (!emailEnabled()) throw new Error("L'envoi d'e-mails n'est pas configuré.");
      if (!["draft", "paused"].includes(campaign.status)) throw new Error("Campagne déjà envoyée.");
      await audit(context.user, "marketing.campaign.sent", campaign.id, { segment: campaign.segment });
      return service.entities.EmailCampaign.update(campaign.id, { status: "sending", started_at: campaign.started_at ?? new Date().toISOString(), launched_by: context.user.email });
    }
    if (data.action === "pause" && campaign.status === "sending") return service.entities.EmailCampaign.update(campaign.id, { status: "paused" });
    if (data.action === "cancel" && ["draft", "paused", "sending"].includes(campaign.status)) return service.entities.EmailCampaign.update(campaign.id, { status: "cancelled" });
    throw new Error("Action impossible dans cet état.");
  });
