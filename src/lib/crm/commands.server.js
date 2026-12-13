// What a connected CRM can do on the platform. One command layer serves the REST API (/api/crm/v1/…) and the
// inbound webhook, so every action — whatever the channel — goes through the same permission check, the same
// validation and the same business code as the back-office (admin-fns *Action functions), and leaves the same
// audit trail. Nothing is acknowledged before the platform has actually done it: the result returned is the
// state read back after the operation.
import { z } from "zod";
import { CRM_ROLES, SENSITIVE_ACTIONS } from "@/lib/crm/catalog";
import { createStore } from "@/lib/entities.server";
import { audit, query, queryOne } from "@/lib/db.server";
import { clientSnapshot, dispatchCrmEvent } from "@/lib/crm.server";
import { DEMO_BALANCE, loadAccount, round2 } from "@/lib/clients.server";
import { notifyUser } from "@/lib/notify.server";

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);

export class CrmError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

const service = () => createStore({ service: true });

// The back-office identity a CRM key acts with: audit entries read "crm:<connection>/<agent>".
function crmActor(ctx, staffRole) {
  return {
    id: `crm:${ctx.connection.id}`,
    email: `crm:${ctx.connection.name ?? ctx.connection.id}${ctx.agent ? `/${ctx.agent}` : ""}`,
    role: "admin",
    staff_role: staffRole,
  };
}

const actionContext = (actor) => {
  const store = createStore({ user: actor });
  return { user: actor, getDb: () => store };
};

function requireScope(ctx, scope) {
  if (!ctx.scopes.includes(scope)) throw new CrmError(403, "forbidden", `Cette clé n'a pas la permission « ${scope} ».`);
}

// A connection restricted to one brokerage company only sees that company's clients.
async function requireClient(ctx, clientId) {
  const id = String(clientId ?? "");
  const snapshot = await clientSnapshot(id);
  if (!snapshot) throw new CrmError(404, "not_found", "Client introuvable");
  const user = await queryOne("select role from app_users where id = $1", [id]);
  if (user?.role !== "user") throw new CrmError(404, "not_found", "Client introuvable");
  if (ctx.connection.company_tag && snapshot.company_tag !== ctx.connection.company_tag) {
    throw new CrmError(404, "not_found", "Client introuvable");
  }
  return snapshot;
}

async function resolveClientId(input) {
  if (input.client_id) return String(input.client_id);
  if (input.email) {
    const row = await queryOne("select id from app_users where lower(email) = lower($1) and role = 'user'", [String(input.email)]);
    if (row) return row.id;
  }
  throw new CrmError(404, "not_found", "Client introuvable (client_id ou email)");
}

const parse = (schema, input) => {
  const result = schema.safeParse(input ?? {});
  if (!result.success) {
    throw new CrmError(422, "invalid", result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; "));
  }
  return result.data;
};

const accountView = (account) => ({
  id: account.id,
  type: account.account_type ?? "real",
  tier: account.tier ?? "Prime",
  currency: account.currency ?? "USD",
  balance: Number(account.balance ?? 0),
  bonus_balance: Number(account.bonus_balance ?? 0),
  leverage: account.leverage ?? 400,
  swap_free: Boolean(account.swap_free),
  created_at: account.created_date,
});

// ---- Reads ---------------------------------------------------------------------------------------------

async function listClients(ctx, input) {
  requireScope(ctx, "clients:read");
  const { limit, updated_since, online, assigned_to, q } = parse(
    z.object({
      limit: z.coerce.number().int().min(1).max(200).default(50),
      offset: z.coerce.number().int().min(0).default(0),
      updated_since: z.string().max(40).optional(),
      online: z.enum(["true", "false"]).optional(),
      assigned_to: z.string().max(120).optional(),
      q: z.string().max(120).optional(),
    }),
    input
  );
  const params = [];
  const where = ["u.role = 'user'"];
  if (updated_since) where.push(`greatest(u.updated_date, coalesce(p.updated_date, u.updated_date)) >= $${params.push(updated_since)}::timestamptz`);
  if (online) where.push(online === "true" ? "u.data->>'presence' = 'online'" : "coalesce(u.data->>'presence', 'offline') <> 'online'");
  if (assigned_to) where.push(`p.data->'crm_agent'->>'id' = $${params.push(assigned_to)}`);
  if (q) where.push(`(u.email ilike $${params.push(`%${q}%`)} or p.data->>'full_name' ilike $${params.length})`);
  if (ctx.connection.company_tag) where.push(`p.data->>'company_tag' = $${params.push(ctx.connection.company_tag)}`);
  const rows = await query(
    `select u.id, u.email, u.full_name, u.created_date, u.updated_date, u.disabled, u.data as user_data, p.data as profile,
            (select coalesce(sum((a.data->>'balance')::numeric), 0) from records a where a.entity = 'TradingAccount' and a.created_by_id = u.id and coalesce(a.data->>'account_type', 'real') = 'real') as real_balance
       from app_users u left join records p on p.entity = 'ClientProfile' and p.created_by_id = u.id
      where ${where.join(" and ")}
      order by u.created_date desc limit ${Number(limit)} offset ${Number(input?.offset ?? 0) || 0}`,
    params
  );
  return {
    data: rows.map((row) => ({
      id: row.id,
      email: row.email,
      name: row.profile?.full_name || row.full_name || "",
      phone: row.profile?.phone ?? "",
      country: row.profile?.country ?? "",
      kyc_status: row.profile?.kyc_status ?? "not_started",
      status: row.disabled ? "suspended" : row.profile?.account_status ?? "active",
      assigned_agent: row.profile?.crm_agent ?? null,
      online: row.user_data?.presence === "online",
      last_seen_at: row.user_data?.last_seen_at ?? null,
      real_balance: Number(row.real_balance ?? 0),
      registered_at: row.created_date,
      updated_at: row.updated_date,
    })),
  };
}

async function getClient(ctx, input) {
  requireScope(ctx, "clients:read");
  const clientId = await resolveClientId(input);
  const snapshot = await requireClient(ctx, clientId);
  const store = service();
  const [accounts, open, profile] = await Promise.all([
    store.entities.TradingAccount.filter({ created_by_id: clientId }, { limit: 5 }),
    store.entities.Position.filter({ created_by_id: clientId, status: "open" }, { limit: 200 }),
    store.entities.ClientProfile.filter({ created_by_id: clientId }, { limit: 1 }),
  ]);
  const p = asList(profile)[0] ?? {};
  return {
    data: {
      ...snapshot,
      address: p.address ?? "",
      city: p.city ?? "",
      date_of_birth: p.date_of_birth ?? null,
      occupation: p.occupation ?? "",
      questionnaire_completed: Boolean(p.questionnaire_completed),
      accounts: asList(accounts).map(accountView),
      open_positions: asList(open).length,
    },
  };
}

async function listFor(ctx, input, entity, scope, map, { sort = "-created_date", filter = {} } = {}) {
  requireScope(ctx, scope);
  const clientId = await resolveClientId(input);
  await requireClient(ctx, clientId);
  const limit = Math.min(Number(input?.limit ?? 100) || 100, 500);
  const rows = asList(await service().entities[entity].filter({ created_by_id: clientId, ...filter }, { sort, limit }));
  return { data: rows.map(map) };
}

const positionView = (row) => ({
  id: row.id,
  account_id: row.account_id ?? null,
  account_type: row.account_type ?? "real",
  symbol: row.symbol,
  side: row.side,
  lots: Number(row.lots),
  open_price: Number(row.open_price),
  close_price: row.close_price != null ? Number(row.close_price) : null,
  stop_loss: row.stop_loss ?? null,
  take_profit: row.take_profit ?? null,
  pnl: row.pnl != null ? Number(row.pnl) : null,
  status: row.status,
  opened_at: row.created_date,
  closed_at: row.closed_at ?? null,
  source: row.source ?? "client",
});

const transactionView = (row) => ({
  id: row.id,
  account_id: row.account_id ?? null,
  type: row.type,
  amount: Number(row.amount),
  currency: row.currency ?? "USD",
  method: row.method ?? "",
  status: row.status,
  reference: row.reference ?? "",
  note: row.note ?? "",
  created_at: row.created_date,
});

const paymentView = (row) => ({
  id: row.id,
  type: row.type,
  status: row.status,
  amount: Number(row.amount),
  credited_amount: row.credited_amount != null ? Number(row.credited_amount) : null,
  currency: row.currency ?? "USD",
  provider: row.provider,
  reference: row.reference,
  external_ref: row.external_ref ?? null,
  payout_ref: row.payout_ref ?? null,
  payout: row.payout_details ? { method: row.payout_details.method ?? row.provider } : null,
  first_approved_by: row.first_approved_by ?? null,
  created_at: row.created_date,
  reviewed_at: row.reviewed_at ?? null,
  note: row.admin_note ?? "",
});

const kycView = (row) => ({
  id: row.id,
  doc_type: row.doc_type,
  status: row.status,
  file_name: row.file_name ?? "",
  rejection_reason: row.rejection_reason ?? "",
  submitted_at: row.created_date,
  reviewed_at: row.reviewed_at ?? null,
});

async function activity(ctx, input) {
  requireScope(ctx, "clients:read");
  const clientId = await resolveClientId(input);
  await requireClient(ctx, clientId);
  const store = service();
  const [notes, tasks, messages, payments, trades, kyc] = await Promise.all([
    store.entities.ClientNote.filter({ client_id: clientId }, { sort: "-created_date", limit: 50 }),
    store.entities.CrmTask.filter({ client_id: clientId }, { sort: "-created_date", limit: 50 }),
    store.entities.ClientMessage.filter({ created_by_id: clientId }, { sort: "-created_date", limit: 50 }),
    store.entities.PaymentOrder.filter({ created_by_id: clientId }, { sort: "-created_date", limit: 50 }),
    store.entities.Position.filter({ created_by_id: clientId }, { sort: "-created_date", limit: 50 }),
    store.entities.KycDocument.filter({ created_by_id: clientId }, { sort: "-created_date", limit: 20 }),
  ]);
  const items = [
    ...asList(notes).map((row) => ({ kind: "note", at: row.created_date, author: row.author_email, text: row.text, id: row.id })),
    ...asList(tasks).map((row) => ({ kind: "task", at: row.created_date, id: row.id, title: row.title, status: row.status, due_at: row.due_at ?? null })),
    ...asList(messages).map((row) => ({ kind: row.channel === "call" ? "call" : "message", at: row.created_date, id: row.id, channel: row.channel, direction: row.direction, subject: row.subject ?? "", text: row.body, status: row.status, agent: row.agent ?? null })),
    ...asList(payments).map((row) => ({ kind: row.type, at: row.created_date, ...paymentView(row) })),
    ...asList(trades).map((row) => ({ kind: "trade", at: row.closed_at ?? row.created_date, ...positionView(row) })),
    ...asList(kyc).map((row) => ({ kind: "kyc", at: row.reviewed_at ?? row.created_date, ...kycView(row) })),
  ].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return { data: items.slice(0, Number(input?.limit ?? 150) || 150) };
}

async function presence(ctx, input) {
  requireScope(ctx, "presence:read");
  if (input?.client_id || input?.email) {
    const snapshot = await requireClient(ctx, await resolveClientId(input));
    return { data: { client_id: snapshot.id, online: snapshot.online, last_seen_at: snapshot.last_seen_at } };
  }
  const params = [];
  let extra = "";
  if (ctx.connection.company_tag) extra = `and exists (select 1 from records p where p.entity = 'ClientProfile' and p.created_by_id = u.id and p.data->>'company_tag' = $${params.push(ctx.connection.company_tag)})`;
  const rows = await query(
    `select u.id, u.email, u.data->>'last_seen_at' as last_seen_at from app_users u
      where u.role = 'user' and u.data->>'presence' = 'online' ${extra} order by u.data->>'last_seen_at' desc limit 500`,
    params
  );
  return { data: rows.map((row) => ({ client_id: row.id, email: row.email, online: true, last_seen_at: row.last_seen_at })) };
}

// Pull feed for CRMs that poll instead of receiving webhooks: events after a cursor (outbox id).
async function events(ctx, input) {
  requireScope(ctx, "clients:read");
  const { after, limit } = parse(z.object({ after: z.coerce.number().int().min(0).default(0), limit: z.coerce.number().int().min(1).max(500).default(100) }), input);
  const rows = await query(
    "select id, payload from crm_outbox where connection_id = $1 and id > $2 order by id limit $3",
    [ctx.connection.id, after, limit]
  );
  return { data: rows.map((row) => row.payload), next_cursor: rows.length ? rows[rows.length - 1].id : after };
}

// ---- Relationship: notes, tasks, assignment, messages, calls -------------------------------------------

async function createNote(ctx, input) {
  requireScope(ctx, "notes:write");
  const data = parse(z.object({ text: z.string().trim().min(1).max(2000) }), input);
  const clientId = await resolveClientId(input);
  await requireClient(ctx, clientId);
  const { adminAddClientNoteAction } = await import("@/lib/desk-actions.server");
  const note = await adminAddClientNoteAction({ data: { userId: clientId, text: data.text }, context: actionContext(crmActor(ctx, "admin")) });
  await service().entities.ClientNote.update(note.id, { source: "crm", connection_id: ctx.connection.id, agent: ctx.agent ?? null });
  return { status: 201, data: { id: note.id, client_id: clientId, text: data.text, created_at: note.created_date } };
}

const taskSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(2000).optional(),
  due_at: z.string().max(40).optional(),
  priority: z.enum(["low", "normal", "high"]).default("normal"),
  assignee: z.string().max(120).optional(),
});

async function createTask(ctx, input) {
  requireScope(ctx, "tasks:write");
  const data = parse(taskSchema, input);
  const clientId = await resolveClientId(input);
  await requireClient(ctx, clientId);
  const task = await service().entities.CrmTask.create({
    client_id: clientId,
    ...data,
    status: "open",
    source: "crm",
    connection_id: ctx.connection.id,
    created_by_agent: ctx.agent ?? null,
  });
  await audit(crmActor(ctx, "admin"), "crm.task.created", task.id, { client: clientId, title: data.title });
  await dispatchCrmEvent(null, "task.created", { client_id: clientId, task: { id: task.id, ...data, status: "open" } });
  return { status: 201, data: { id: task.id, client_id: clientId, ...data, status: "open", created_at: task.created_date } };
}

async function updateTask(ctx, input) {
  requireScope(ctx, "tasks:write");
  const data = parse(
    z.object({
      task_id: z.string().min(1).max(64),
      status: z.enum(["open", "in_progress", "done", "cancelled"]).optional(),
      title: z.string().trim().min(1).max(200).optional(),
      due_at: z.string().max(40).optional(),
      assignee: z.string().max(120).optional(),
    }),
    input
  );
  const store = service();
  const task = await store.entities.CrmTask.get(data.task_id).catch(() => null);
  if (!task) throw new CrmError(404, "not_found", "Tâche introuvable");
  await requireClient(ctx, task.client_id);
  const { task_id: _id, ...patch } = data;
  const updated = await store.entities.CrmTask.update(task.id, { ...patch, ...(patch.status === "done" ? { done_at: new Date().toISOString() } : {}) });
  await dispatchCrmEvent(null, "task.updated", { client_id: task.client_id, task: { id: task.id, ...patch } });
  return { data: { id: updated.id, client_id: updated.client_id, title: updated.title, status: updated.status, due_at: updated.due_at ?? null } };
}

async function listTasks(ctx, input) {
  requireScope(ctx, "clients:read");
  const filter = {};
  if (input?.client_id || input?.email) {
    filter.client_id = await resolveClientId(input);
    await requireClient(ctx, filter.client_id);
  }
  if (input?.status) filter.status = String(input.status);
  const rows = asList(await service().entities.CrmTask.filter(filter, { sort: "-created_date", limit: 200 }));
  return { data: rows.map((row) => ({ id: row.id, client_id: row.client_id, title: row.title, description: row.description ?? "", status: row.status, priority: row.priority, due_at: row.due_at ?? null, assignee: row.assignee ?? null, created_at: row.created_date })) };
}

async function assignClient(ctx, input) {
  requireScope(ctx, "clients:assign");
  const data = parse(z.object({ agent_id: z.string().min(1).max(120), agent_name: z.string().max(120).optional(), agent_email: z.string().email().max(160).optional(), agent_phone: z.string().max(40).optional() }), input);
  const clientId = await resolveClientId(input);
  await requireClient(ctx, clientId);
  const store = service();
  const profile = asList(await store.entities.ClientProfile.filter({ created_by_id: clientId }, { limit: 1 }))[0];
  if (!profile) throw new CrmError(409, "no_profile", "Ce client n'a pas encore de dossier.");
  const agent = { id: data.agent_id, name: data.agent_name ?? data.agent_id, email: data.agent_email ?? null, phone: data.agent_phone ?? null, connection_id: ctx.connection.id, assigned_at: new Date().toISOString() };
  await store.entities.ClientProfile.update(profile.id, { crm_agent: agent });
  await audit(crmActor(ctx, "admin"), "crm.client.assigned", clientId, { agent: agent.id });
  await dispatchCrmEvent(null, "client.assigned", { client_id: clientId, agent });
  return { data: { client_id: clientId, assigned_agent: agent } };
}

async function sendWhatsapp(phone, text) {
  const { getPspCredentials } = await import("@/lib/vault.server");
  const credentials = await getPspCredentials("whatsapp").catch(() => ({}));
  if (!credentials.phone_number_id || !credentials.access_token) {
    throw new CrmError(409, "whatsapp_not_configured", "WhatsApp Business n'est pas connecté (back-office > CRM > WhatsApp).", {
      link: `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`,
    });
  }
  const response = await fetch(`https://graph.facebook.com/v21.0/${credentials.phone_number_id}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${credentials.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to: phone.replace(/\D/g, ""), type: "text", text: { body: text.slice(0, 4096) } }),
    signal: AbortSignal.timeout(10000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new CrmError(502, "whatsapp_failed", body?.error?.message ?? `WhatsApp a refusé le message (HTTP ${response.status}).`);
  }
  return body?.messages?.[0]?.id ?? null;
}

async function sendMessage(ctx, input) {
  requireScope(ctx, "messages:write");
  const data = parse(
    z.object({
      channel: z.enum(["email", "whatsapp", "in_app"]),
      subject: z.string().trim().max(160).optional(),
      body: z.string().trim().min(1).max(4000),
      cta_label: z.string().max(60).optional(),
      cta_url: z.string().url().max(500).optional(),
    }),
    input
  );
  const clientId = await resolveClientId(input);
  const client = await requireClient(ctx, clientId);
  let providerId = null;
  if (data.channel === "email") {
    const { emailEnabled, sendEmail } = await import("@/lib/email.server");
    if (!emailEnabled()) throw new CrmError(409, "email_not_configured", "L'envoi d'e-mails n'est pas configuré sur la plateforme.");
    const sent = await sendEmail({
      to: client.email,
      subject: data.subject || "Message de votre conseiller Fintex Capital",
      title: data.subject || "Message de votre conseiller",
      lines: [`Bonjour ${client.name?.split(" ")[0] || ""},`.replace(" ,", ","), ...data.body.split(/\n{2,}/)],
      cta: data.cta_url ? { label: data.cta_label || "Ouvrir", url: data.cta_url } : null,
      translateContent: false,
    });
    if (!sent) throw new CrmError(502, "email_failed", "Le fournisseur d'e-mail a refusé l'envoi.");
  } else if (data.channel === "whatsapp") {
    if (!client.phone) throw new CrmError(409, "no_phone", "Aucun numéro de téléphone sur le dossier du client.");
    providerId = await sendWhatsapp(client.phone, data.body);
  } else {
    await notifyUser(null, clientId, { title: data.subject || "Message de votre conseiller", message: data.body, category: "message", severity: "info", link: "/support", email: false });
  }
  const message = await service().entities.ClientMessage.create({
    created_by_id: clientId,
    channel: data.channel,
    direction: "outbound",
    subject: data.subject ?? "",
    body: data.body,
    status: "sent",
    provider_message_id: providerId,
    agent: ctx.agent ?? null,
    connection_id: ctx.connection.id,
  });
  await audit(crmActor(ctx, "admin"), "crm.message.sent", clientId, { channel: data.channel });
  await dispatchCrmEvent(null, "message.sent", { client_id: clientId, message: { id: message.id, channel: data.channel, subject: data.subject ?? "", agent: ctx.agent ?? null } });
  return { status: 201, data: { id: message.id, client_id: clientId, channel: data.channel, status: "sent", provider_message_id: providerId } };
}

async function logCall(ctx, input) {
  requireScope(ctx, "messages:write");
  const data = parse(
    z.object({
      direction: z.enum(["inbound", "outbound"]).default("outbound"),
      outcome: z.enum(["answered", "no_answer", "busy", "voicemail", "failed"]).default("answered"),
      duration_seconds: z.coerce.number().int().min(0).max(86400).default(0),
      summary: z.string().max(2000).optional(),
      recording_url: z.string().url().max(500).optional(),
    }),
    input
  );
  const clientId = await resolveClientId(input);
  await requireClient(ctx, clientId);
  const call = await service().entities.ClientMessage.create({
    created_by_id: clientId,
    channel: "call",
    direction: data.direction,
    body: data.summary ?? "",
    status: data.outcome,
    duration_seconds: data.duration_seconds,
    recording_url: data.recording_url ?? null,
    agent: ctx.agent ?? null,
    connection_id: ctx.connection.id,
  });
  await dispatchCrmEvent(null, "call.logged", { client_id: clientId, call: { id: call.id, ...data, agent: ctx.agent ?? null } });
  return { status: 201, data: { id: call.id, client_id: clientId, ...data } };
}

// ---- Accounts ------------------------------------------------------------------------------------------

async function createAccount(ctx, input) {
  requireScope(ctx, "accounts:write");
  const data = parse(z.object({ kind: z.enum(["real", "demo"]) }), input);
  const clientId = await resolveClientId(input);
  await requireClient(ctx, clientId);
  const store = service();
  const before = asList(await store.entities.TradingAccount.filter({ created_by_id: clientId, account_type: data.kind }, { limit: 1 }))[0];
  const account = await loadAccount(store, clientId, data.kind);
  const created = !before;
  if (created) {
    await audit(crmActor(ctx, "admin"), "account.created", account.id, { client: clientId, kind: data.kind });
    await dispatchCrmEvent(null, "account.created", { client_id: clientId, account: accountView(account) });
  }
  return { status: created ? 201 : 200, data: { ...accountView(account), created, ...(data.kind === "demo" && created ? { initial_balance: DEMO_BALANCE } : {}) } };
}

async function updateAccount(ctx, input) {
  requireScope(ctx, "accounts:write");
  const data = parse(z.object({ tier: z.enum(["prime", "pro", "elite"]).optional(), swap_free: z.boolean().optional() }), input);
  const clientId = await resolveClientId(input);
  await requireClient(ctx, clientId);
  const { adminSetTierAction, adminSetSwapFreeAction } = await import("@/lib/desk-actions.server");
  const context = actionContext(crmActor(ctx, "finance"));
  if (data.tier) await adminSetTierAction({ data: { userId: clientId, tier: data.tier }, context });
  if (data.swap_free !== undefined) await adminSetSwapFreeAction({ data: { userId: clientId, swap_free: data.swap_free }, context });
  const account = await loadAccount(service(), clientId, "real");
  return { data: accountView(account) };
}

// ---- Sensitive actions (KYC, payments, balance, suspension) ------------------------------------------

async function executeSensitive(action, ctx, input, actor) {
  const context = actionContext(actor);
  const admin = await import("@/lib/desk-actions.server");
  if (action === "kyc.review") {
    const data = parse(z.object({ doc_id: z.string().min(1).max(64), decision: z.enum(["approve", "reject"]), note: z.string().max(300).optional() }), input);
    const doc = await service().entities.KycDocument.get(data.doc_id).catch(() => null);
    if (!doc) throw new CrmError(404, "not_found", "Document introuvable");
    await requireClient(ctx, doc.created_by_id);
    if (data.decision === "reject" && !data.note?.trim()) throw new CrmError(422, "invalid", "Motif du refus obligatoire (note).");
    const result = await admin.adminReviewKycAction({ data: { docId: doc.id, status: data.decision === "approve" ? "approved" : "rejected", note: data.note }, context });
    const after = await service().entities.KycDocument.get(doc.id);
    return { data: { doc_id: doc.id, client_id: doc.created_by_id, doc_status: after.status, kyc_status: result.kyc_status ?? null } };
  }
  if (action === "payments.review") {
    const data = parse(
      z.object({
        order_id: z.string().min(1).max(64),
        action: z.enum(["credit", "approve", "pay", "reject"]),
        note: z.string().max(300).optional(),
        credited_amount: z.number().positive().max(1000000).optional(),
        payout_ref: z.string().trim().min(3).max(160).optional(),
      }),
      input
    );
    const order = await service().entities.PaymentOrder.get(data.order_id).catch(() => null);
    if (!order) throw new CrmError(404, "not_found", "Opération introuvable");
    await requireClient(ctx, order.created_by_id);
    const result = await admin.adminReviewPaymentAction({ data: { orderId: order.id, action: data.action, note: data.note, credited_amount: data.credited_amount, payout_ref: data.payout_ref }, context });
    const after = await service().entities.PaymentOrder.get(order.id);
    return { data: { ...paymentView(after), client_id: after.created_by_id, pending_second_approval: Boolean(result.pendingSecondApproval) } };
  }
  if (action === "accounts.credit") {
    const data = parse(z.object({ amount: z.number().min(-100000).max(100000).refine((v) => v !== 0, "non nul"), account_type: z.enum(["real", "demo"]).default("real"), note: z.string().max(200).optional() }), input);
    const clientId = await resolveClientId(input);
    await requireClient(ctx, clientId);
    await admin.adminCreditAccountAction({ data: { userId: clientId, amount: round2(data.amount), account_type: data.account_type, note: data.note ?? "Opération CRM" }, context });
    const account = await loadAccount(service(), clientId, data.account_type);
    await dispatchCrmEvent(null, "balance.adjusted", { client_id: clientId, account: accountView(account), amount: round2(data.amount), note: data.note ?? "" });
    return { data: accountView(account) };
  }
  if (action === "clients.status") {
    const data = parse(z.object({ status: z.enum(["active", "suspended"]), reason: z.string().max(300).optional() }), input);
    const clientId = await resolveClientId(input);
    await requireClient(ctx, clientId);
    await admin.adminSetClientStatusAction({ data: { userId: clientId, disabled: data.status === "suspended", reason: data.reason }, context });
    const row = await queryOne("select disabled from app_users where id = $1", [clientId]);
    return { data: { client_id: clientId, status: row.disabled ? "suspended" : "active" } };
  }
  throw new CrmError(404, "unknown_action", "Action inconnue");
}

const SENSITIVE_SCOPE = { "kyc.review": "kyc:review", "payments.review": "payments:review", "accounts.credit": "accounts:credit", "clients.status": "clients:status" };
const STAFF_ROLE = { "kyc.review": "compliance", "payments.review": "finance", "accounts.credit": "finance", "clients.status": "compliance" };

// With finance mode "desk_confirm" (default) a sensitive CRM request becomes a CrmApproval: it is executed — with
// the platform's checks — only when a back-office member confirms it, and the CRM is told the real outcome.
async function sensitive(action, ctx, input) {
  requireScope(ctx, SENSITIVE_SCOPE[action]);
  if ((ctx.connection.finance_mode ?? "desk_confirm") === "direct") {
    return executeSensitive(action, ctx, input, crmActor(ctx, STAFF_ROLE[action]));
  }
  // Validate now so the CRM gets input errors immediately, not after the desk review.
  const { client_id: clientHint, email } = input ?? {};
  let clientId = null;
  if (action === "kyc.review" && input?.doc_id) clientId = (await service().entities.KycDocument.get(String(input.doc_id)).catch(() => null))?.created_by_id;
  else if (action === "payments.review" && input?.order_id) clientId = (await service().entities.PaymentOrder.get(String(input.order_id)).catch(() => null))?.created_by_id;
  else clientId = await resolveClientId({ client_id: clientHint, email });
  if (!clientId) throw new CrmError(404, "not_found", "Cible introuvable");
  await requireClient(ctx, clientId);
  const approval = await service().entities.CrmApproval.create({
    action,
    input,
    client_id: clientId,
    status: "pending",
    connection_id: ctx.connection.id,
    connection_name: ctx.connection.name ?? ctx.connection.id,
    agent: ctx.agent ?? null,
    requested_at: new Date().toISOString(),
  });
  await audit(crmActor(ctx, STAFF_ROLE[action]), "crm.request.pending", approval.id, { action, client: clientId });
  await dispatchCrmEvent(null, "crm.request.pending", { client_id: clientId, request: { id: approval.id, action, agent: ctx.agent ?? null } });
  return {
    status: 202,
    data: { request_id: approval.id, action, status: "pending_confirmation", message: "Demande transmise au back-office : exécutée après confirmation." },
  };
}

// Back-office decision on a CRM request (lib/crm-fns.js): runs it as the confirming staff member.
export async function resolveApproval(approvalId, staffUser, decision, note = "") {
  const store = service();
  const approval = await store.entities.CrmApproval.get(approvalId);
  if (approval.status !== "pending") throw new Error("Cette demande a déjà été traitée.");
  const claimed = await store.entities.CrmApproval.update(approval.id, { status: "processing" }, { where: { status: "pending" } }).catch(() => null);
  if (!claimed) throw new Error("Cette demande a déjà été traitée.");
  const connection = (await store.entities.CrmConnection.get(approval.connection_id).catch(() => null)) ?? { id: approval.connection_id, name: approval.connection_name };
  const ctx = { connection: { ...connection, finance_mode: "direct" }, agent: approval.agent, scopes: Object.keys(SENSITIVE_SCOPE).map((key) => SENSITIVE_SCOPE[key]) };
  let outcome;
  if (decision === "decline") {
    outcome = { status: "declined", note };
  } else {
    try {
      const result = await executeSensitive(approval.action, ctx, approval.input, staffUser);
      outcome = { status: "executed", result: result.data };
    } catch (error) {
      outcome = { status: "failed", error: error.message };
    }
  }
  await store.entities.CrmApproval.update(approval.id, {
    status: outcome.status,
    resolved_by: staffUser.email,
    resolved_at: new Date().toISOString(),
    resolution_note: note,
    result: outcome.result ?? null,
    error: outcome.error ?? null,
  });
  await audit(staffUser, `crm.request.${outcome.status}`, approval.id, { action: approval.action, client: approval.client_id });
  await dispatchCrmEvent(null, "crm.request.resolved", { client_id: approval.client_id, request: { id: approval.id, action: approval.action, ...outcome } });
  return outcome;
}

async function getRequest(ctx, input) {
  const approval = await service().entities.CrmApproval.get(String(input?.request_id ?? "")).catch(() => null);
  if (!approval || approval.connection_id !== ctx.connection.id) throw new CrmError(404, "not_found", "Demande introuvable");
  return { data: { request_id: approval.id, action: approval.action, status: approval.status, result: approval.result ?? null, error: approval.error ?? null, resolved_at: approval.resolved_at ?? null } };
}

async function whoami(ctx) {
  return { data: { connection: { id: ctx.connection.id, name: ctx.connection.name, provider: ctx.connection.provider, company: ctx.connection.company ?? null, finance_mode: ctx.connection.finance_mode ?? "desk_confirm" }, key: { role: ctx.role, scopes: ctx.scopes }, agent: ctx.agent ?? null } };
}

export const COMMANDS = {
  whoami,
  "clients.list": listClients,
  "clients.get": getClient,
  "clients.activity": activity,
  "clients.accounts": (ctx, input) => listFor(ctx, input, "TradingAccount", "clients:read", accountView, { sort: "created_date" }),
  "clients.positions": (ctx, input) => listFor(ctx, input, "Position", "clients:read", positionView, input?.status ? { filter: { status: String(input.status) } } : {}),
  "clients.transactions": (ctx, input) => listFor(ctx, input, "Transaction", "finance:read", transactionView),
  "clients.payments": (ctx, input) => listFor(ctx, input, "PaymentOrder", "finance:read", paymentView),
  "clients.kyc": (ctx, input) => listFor(ctx, input, "KycDocument", "clients:read", kycView),
  "clients.assign": assignClient,
  "presence.list": presence,
  "events.list": events,
  "notes.create": createNote,
  "tasks.list": listTasks,
  "tasks.create": createTask,
  "tasks.update": updateTask,
  "messages.send": sendMessage,
  "calls.log": logCall,
  "accounts.create": createAccount,
  "accounts.update": updateAccount,
  "requests.get": getRequest,
  ...Object.fromEntries(SENSITIVE_ACTIONS.map((action) => [action, (ctx, input) => sensitive(action, ctx, input)])),
};

export const roleScopes = (role) => CRM_ROLES[role]?.scopes ?? CRM_ROLES.agent.scopes;
