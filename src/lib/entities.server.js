// Business data store on Neon. Every entity lives in the `records` table (jsonb document + owner columns).
//
// `createStore({ user })` acts as a signed-in visitor: the access rules below apply to every read and write.
// `createStore({ service: true })` is the trusted server role: rules are bypassed, so only use it after the
// caller has been authenticated and authorized (requireUser + ownership/role check).
//
// API, shared by every entity:
//   list(sort?, limit?)                 filter(query, sortOrOptions?, limit?)
//   get(id)                             create(data)          update(id, patch)        delete(id)
//   increment(id, field, delta, { min, patch })   atomic numeric change (balances), refused if result < min
import { query, queryOne } from "@/lib/db.server";

// owner: column (created_by_id) or data field (user_id) that designates the record owner.
// read/update/delete: "owner" (owner or admin) | "admin" | "all". create: "user" | "admin".
const OWNED = { owner: "created_by_id", read: "owner", create: "user", update: "owner", delete: "owner" };

export const ENTITY_RULES = {
  // Bots and protections are written by the server only (lib/bots-fns.js, lib/automation.server.js).
  // Desk-only notes on a client file.
  ClientNote: { read: "admin", create: "admin", update: "admin", delete: "admin" },
  // CRM connectors and the work they share with the platform (tasks, approvals): back-office only.
  CrmConnection: { read: "admin", create: "admin", update: "admin", delete: "admin" },
  CrmTask: { read: "admin", create: "admin", update: "admin", delete: "admin" },
  CrmApproval: { read: "admin", create: "admin", update: "admin", delete: "admin" },
  EmailCampaign: { read: "admin", create: "admin", update: "admin", delete: "admin" },
  AiAnalysis: { read: "admin", create: "admin", update: "admin", delete: "admin" },
  // Messages between agents and a trader (created_by_id = the trader, who can read them).
  ClientMessage: { owner: "created_by_id", read: "owner", create: "admin", update: "admin", delete: "admin" },
  Bot: { owner: "created_by_id", read: "owner", create: "admin", update: "admin", delete: "admin" },
  Protection: { owner: "created_by_id", read: "owner", create: "admin", update: "admin", delete: "admin" },
  BlogPost: { owner: "created_by_id", read: "all", create: "admin", update: "admin", delete: "admin" },
  ClientProfile: { ...OWNED, delete: "admin" },
  KycDocument: OWNED,
  Notification: { owner: "user_id", read: "owner", create: "admin", update: "owner", delete: "owner" },
  PaymentOrder: { ...OWNED, update: "admin", delete: "admin" },
  PendingOrder: OWNED,
  PlatformSetting: { owner: "created_by_id", read: "admin", create: "admin", update: "admin", delete: "admin" },
  Position: OWNED,
  PriceAlert: OWNED,
  SupportTicket: OWNED,
  TradingAccount: { ...OWNED, update: "admin", delete: "admin" },
  Transaction: OWNED,
};

// Records that belong to one trading account (real or demo). A client only reads those of the account they
// are trading on; records without account_id predate demo accounts and belong to the real account.
const ACCOUNT_SCOPED = new Set(["Position", "PendingOrder", "Transaction", "Bot", "Protection"]);

function accountClause(user, kind, params) {
  const owner = params.push(user.id);
  const type = params.push(kind);
  const accountId = `(select a.id from records a where a.entity = 'TradingAccount' and a.created_by_id = $${owner} and a.data->>'account_type' = $${type} order by a.created_date limit 1)`;
  return kind === "demo" ? `data->>'account_id' = ${accountId}` : `(data->>'account_id' is null or data->>'account_id' = ${accountId})`;
}

const META_COLUMNS = new Set(["id", "created_by_id", "created_by", "created_date", "updated_date"]);
const FIELD_NAME = /^[a-z][a-z0-9_]{0,63}$/;

const httpError = (status, message) => Object.assign(new Error(message), { status });

export const toRecord = (row) =>
  row
    ? {
        ...(row.data ?? {}),
        id: row.id,
        created_by_id: row.created_by_id,
        created_by: row.created_by,
        created_date: row.created_date instanceof Date ? row.created_date.toISOString() : row.created_date,
        updated_date: row.updated_date instanceof Date ? row.updated_date.toISOString() : row.updated_date,
      }
    : null;

// Strips meta fields and undefined values from a client payload.
function cleanData(data) {
  const out = {};
  for (const [key, value] of Object.entries(data ?? {})) {
    if (META_COLUMNS.has(key) || value === undefined) continue;
    if (!FIELD_NAME.test(key)) throw httpError(400, `Champ invalide : ${key}`);
    out[key] = value;
  }
  return out;
}

function orderBy(sort) {
  const raw = typeof sort === "string" && sort ? sort : "-created_date";
  const desc = raw.startsWith("-");
  const field = desc ? raw.slice(1) : raw;
  if (!FIELD_NAME.test(field)) throw httpError(400, "Tri invalide");
  const expr = META_COLUMNS.has(field) ? field : `data->>'${field}'`;
  return `${expr} ${desc ? "desc" : "asc"} nulls last, id ${desc ? "desc" : "asc"}`;
}

const clampLimit = (limit, fallback = 500) => Math.max(1, Math.min(Number(limit) || fallback, 1000));

// WHERE builder for an equality query object. Meta columns compare directly; other fields go through jsonb.
function whereFor(entity, conditions, params) {
  const clauses = [`entity = $${params.push(entity)}`];
  const contained = {};
  for (const [key, value] of Object.entries(conditions ?? {})) {
    if (value === undefined) continue;
    if (!FIELD_NAME.test(key)) throw httpError(400, `Filtre invalide : ${key}`);
    if (META_COLUMNS.has(key)) {
      if (value === null) clauses.push(`${key} is null`);
      else clauses.push(`${key} = $${params.push(String(value))}`);
    } else if (value === null) {
      clauses.push(`(data->'${key}' is null or data->'${key}' = 'null'::jsonb)`);
    } else if (typeof value === "object") {
      throw httpError(400, `Filtre non supporté sur ${key}`);
    } else {
      contained[key] = value;
    }
  }
  if (Object.keys(contained).length) clauses.push(`data @> $${params.push(JSON.stringify(contained))}::jsonb`);
  return clauses;
}

function ownerClause(rule, user, params) {
  if (rule.owner === "created_by_id") return `created_by_id = $${params.push(user.id)}`;
  return `data->>'${rule.owner}' = $${params.push(user.id)}`;
}

export function createStore({ user = null, service = false, accountKind = null } = {}) {
  const isAdmin = service || user?.role === "admin";
  const scopeAccount = (entity, params) =>
    !service && !isAdmin && user && accountKind && ACCOUNT_SCOPED.has(entity) ? accountClause(user, accountKind, params) : null;

  // Access check for an operation: returns an extra SQL clause, or throws.
  function access(entity, op, params) {
    const rule = ENTITY_RULES[entity];
    if (!rule) throw httpError(400, `Entité inconnue : ${entity}`);
    if (service) return null;
    if (!user) throw httpError(401, "Connexion requise");
    const level = rule[op];
    if (level === "all" || isAdmin) return null;
    if (level === "admin") throw httpError(403, "Accès refusé");
    return ownerClause(rule, user, params);
  }

  const entityApi = (entity) => {
    async function filter(conditions = {}, sortOrOptions, limitArg) {
      const options = typeof sortOrOptions === "object" && sortOrOptions !== null ? sortOrOptions : { sort: sortOrOptions, limit: limitArg };
      const params = [];
      const clauses = whereFor(entity, conditions, params);
      const extra = access(entity, "read", params);
      if (extra) clauses.push(extra);
      const scoped = scopeAccount(entity, params);
      if (scoped) clauses.push(scoped);
      const sqlText = `select * from records where ${clauses.join(" and ")} order by ${orderBy(options.sort)} limit ${clampLimit(options.limit)} offset ${Math.max(0, Number(options.skip) || 0)}`;
      return (await query(sqlText, params)).map(toRecord);
    }

    async function get(id) {
      const params = [];
      const clauses = whereFor(entity, { id }, params);
      const extra = access(entity, "read", params);
      if (extra) clauses.push(extra);
      const row = await queryOne(`select * from records where ${clauses.join(" and ")}`, params);
      if (!row) throw httpError(404, "Élément introuvable");
      return toRecord(row);
    }

    async function create(data = {}) {
      access(entity, "create", []);
      const ownerId = service ? data.created_by_id ?? null : user.id;
      const ownerEmail = service ? data.created_by ?? null : user.email;
      const row = await queryOne(
        "insert into records (entity, created_by_id, created_by, data) values ($1, $2, $3, $4::jsonb) returning *",
        [entity, ownerId, ownerEmail, JSON.stringify(cleanData(data))]
      );
      // A trader writing to support reaches their CRM agent too.
      if (entity === "SupportTicket" && !service && user?.role === "user") {
        await import("@/lib/crm.server")
          .then(({ dispatchCrmEvent }) =>
            dispatchCrmEvent(null, "message.received", {
              client_id: user.id,
              message: { id: row.id, channel: "support", subject: data.subject ?? "", body: String(data.message ?? data.description ?? "").slice(0, 2000), category: data.category ?? null },
            })
          )
          .catch(() => null);
      }
      return toRecord(row);
    }

    // `where` adds conditions (e.g. { status: "open" }): the update then only applies if they still hold,
    // and a 409 is thrown otherwise — a compare-and-set that keeps state transitions single-shot.
    async function update(id, patch = {}, { where = null } = {}) {
      const params = [JSON.stringify(cleanData(patch))];
      const clauses = whereFor(entity, { ...(where ?? {}), id }, params);
      const extra = access(entity, "update", params);
      if (extra) clauses.push(extra);
      const row = await queryOne(
        `update records set data = data || $1::jsonb, updated_date = now() where ${clauses.join(" and ")} returning *`,
        params
      );
      if (!row) throw where ? httpError(409, "Cet élément a déjà été traité.") : httpError(404, "Élément introuvable");
      return toRecord(row);
    }

    async function remove(id) {
      const params = [];
      const clauses = whereFor(entity, { id }, params);
      const extra = access(entity, "delete", params);
      if (extra) clauses.push(extra);
      const row = await queryOne(`delete from records where ${clauses.join(" and ")} returning id`, params);
      if (!row) throw httpError(404, "Élément introuvable");
      return { id: row.id };
    }

    // Atomic numeric change in one statement: no lost update when two requests race on a balance.
    async function increment(id, field, delta, { min = null, patch = {} } = {}) {
      if (!FIELD_NAME.test(field)) throw httpError(400, "Champ invalide");
      const params = [Number(delta), JSON.stringify(cleanData(patch))];
      const clauses = whereFor(entity, { id }, params);
      const extra = access(entity, "update", params);
      if (extra) clauses.push(extra);
      const current = `coalesce((data->>'${field}')::numeric, 0)`;
      if (min !== null) clauses.push(`${current} + $1 >= $${params.push(Number(min))}`);
      const row = await queryOne(
        `update records set data = (data || $2::jsonb) || jsonb_build_object('${field}', round(${current} + $1, 2)),
           updated_date = now() where ${clauses.join(" and ")} returning *`,
        params
      );
      if (!row) {
        if (min !== null) throw httpError(409, "Solde insuffisant pour cette opération.");
        throw httpError(404, "Élément introuvable");
      }
      return toRecord(row);
    }

    return {
      list: (sort, limit) => filter({}, { sort, limit }),
      filter,
      get,
      create,
      update,
      delete: remove,
      increment,
    };
  };

  const entities = Object.fromEntries(Object.keys(ENTITY_RULES).map((name) => [name, entityApi(name)]));
  entities.User = usersApi({ user, service, isAdmin });

  const store = { entities, user };
  if (!service) {
    let serviceStore;
    Object.defineProperty(store, "asServiceRole", { get: () => (serviceStore ??= createStore({ service: true })) });
  }
  return store;
}

// ---- Users (app_users table) -------------------------------------------------------------

const USER_COLUMNS = new Set(["full_name", "role", "staff_role", "email_verified", "disabled"]);

// The staff second-factor secret (data.mfa) is never part of a user object: only lib/staff-mfa-fns.js reads it.
const withoutMfa = (data) => {
  const { mfa: _mfa, ...rest } = data ?? {};
  return rest;
};

export const toUser = (row) =>
  row
    ? {
        ...withoutMfa(row.data),
        id: row.id,
        email: row.email,
        full_name: row.full_name ?? "",
        role: row.role,
        staff_role: row.staff_role ?? null,
        email_verified: row.email_verified,
        disabled: row.disabled,
        created_date: row.created_date instanceof Date ? row.created_date.toISOString() : row.created_date,
        updated_date: row.updated_date instanceof Date ? row.updated_date.toISOString() : row.updated_date,
        last_login_at: row.last_login_at instanceof Date ? row.last_login_at.toISOString() : row.last_login_at ?? null,
      }
    : null;

function usersApi({ service, isAdmin }) {
  const guard = () => {
    if (!isAdmin) throw httpError(403, "Accès refusé");
  };

  async function list(sort = "-created_date", limit = 1000) {
    guard();
    const raw = typeof sort === "string" && sort ? sort : "-created_date";
    const desc = raw.startsWith("-");
    const field = desc ? raw.slice(1) : raw;
    const column = ["created_date", "updated_date", "email", "full_name"].includes(field) ? field : "created_date";
    const rows = await query(`select * from app_users order by ${column} ${desc ? "desc" : "asc"} limit ${clampLimit(limit, 1000)}`);
    return rows.map(toUser);
  }

  async function get(id) {
    guard();
    const row = await queryOne("select * from app_users where id = $1", [id]);
    if (!row) throw httpError(404, "Utilisateur introuvable");
    return toUser(row);
  }

  async function filter(conditions = {}) {
    guard();
    if (conditions.id) return [await get(conditions.id)].filter(Boolean);
    if (conditions.email) {
      const row = await queryOne("select * from app_users where email = $1", [String(conditions.email).toLowerCase()]);
      return row ? [toUser(row)] : [];
    }
    const users = await list();
    return users.filter((u) => Object.entries(conditions).every(([k, v]) => u[k] === v));
  }

  // Role changes are server-side only (service role): an admin session cannot promote itself via this API.
  async function update(id, patch = {}) {
    if (!service) throw httpError(403, "Accès refusé");
    const sets = [];
    const params = [id];
    const data = {};
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue;
      if (USER_COLUMNS.has(key)) sets.push(`${key} = $${params.push(value)}`);
      else if (!["id", "email", "password_hash", "created_date", "updated_date"].includes(key)) {
        if (!FIELD_NAME.test(key)) throw httpError(400, `Champ invalide : ${key}`);
        data[key] = value;
      }
    }
    if (Object.keys(data).length) sets.push(`data = data || $${params.push(JSON.stringify(data))}::jsonb`);
    if (!sets.length) return get(id);
    const row = await queryOne(`update app_users set ${sets.join(", ")}, updated_date = now() where id = $1 returning *`, params);
    if (!row) throw httpError(404, "Utilisateur introuvable");
    return toUser(row);
  }

  return { list, get, filter, update };
}
