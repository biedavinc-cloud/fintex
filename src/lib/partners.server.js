// Partner programme engine (IB, affiliates, Master IB / Sub-IB): CPA commission per qualified trader.
//
// Everything here runs on the server from confirmed backend data, never from what a browser sends:
//   attribution   at registration, from the referral link cookie or the code typed in the sign-up form;
//   qualification re-evaluated on each confirmed event (KYC approved, deposit credited, real position opened,
//                 client status change) and by the background sweep, reading the records themselves;
//   month         count of qualified traders in the UTC calendar month → level → rate applied to the whole
//                 cohort; Sub-IB / Master IB shares split one acquisition budget, never paid twice;
//   closing       month frozen, reconciled, statement written, net amount booked to "pending validation";
//   validation    after the hold period, reconciled again and moved to the available balance;
//   withdrawals   from the available balance only, to a verified beneficiary, through finance approval.
// Money moves only as rows in partner_ledger (append-only, idempotent entry keys); decisions are journaled in
// partner_events (append-only) and in the platform audit_log.
import { audit, query, queryOne, sql } from "@/lib/db.server";
import {
  DEFAULT_CONFIG,
  levelByKey,
  levelFor,
  monthOf,
  normalizeConfig,
  normalizeRefCode,
  partnerRequirements,
  round2,
} from "@/lib/partners";

const fail = (message, status = 400) => Object.assign(new Error(message), { status });

// ── configuration ────────────────────────────────────────────────────────────────────────────────────────
let configCache = null;
export async function getPartnerConfig({ fresh = false } = {}) {
  if (!fresh && configCache && configCache.at > Date.now() - 60_000) return configCache.value;
  const row = await queryOne("select id, config from partner_config where status = 'active' limit 1").catch(() => null);
  const value = { ...normalizeConfig(row?.config ?? DEFAULT_CONFIG), version: row?.id ?? 0 };
  configCache = { at: Date.now(), value };
  return value;
}
export const forgetPartnerConfig = () => {
  configCache = null;
};

// Several statements in one database transaction (one HTTP round-trip).
export function transaction(statements) {
  const client = sql();
  return client.transaction(statements.map(([text, params = []]) => client.query(text, params)));
}

export async function logEvent(partnerId, kind, data = {}, { actor = null, clientId = null } = {}) {
  await query(
    "insert into partner_events (partner_id, client_id, kind, actor_id, actor_email, data) values ($1, $2, $3, $4, $5, $6)",
    [partnerId, clientId, kind, actor?.id ?? null, actor?.email ?? (actor ? null : "système"), JSON.stringify(data)]
  ).catch((error) => console.error("partner_event", kind, error?.message ?? error));
}

async function notify(userId, message) {
  try {
    const { notifyUser } = await import("@/lib/notify.server");
    await notifyUser(null, userId, { category: "partner", link: "/partenaire", ...message });
  } catch (error) {
    console.error("partner_notify", error?.message ?? error);
  }
}

async function crm(event, payload) {
  try {
    const { dispatchCrmEvent } = await import("@/lib/crm.server");
    await dispatchCrmEvent(null, event, payload);
  } catch (error) {
    console.error("partner_crm", event, error?.message ?? error);
  }
}

// ── partners ─────────────────────────────────────────────────────────────────────────────────────────────
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join("");
}

export const partnerByUser = (userId) => queryOne("select * from partners where user_id = $1", [userId]);
export const partnerById = (id) => queryOne("select * from partners where id = $1", [id]);
export const partnerByCode = (code) => {
  const clean = normalizeRefCode(code);
  return clean ? queryOne("select * from partners where code = $1", [clean]) : Promise.resolve(null);
};

const isoOf = (value) => (value instanceof Date ? value.toISOString() : value ?? null);

// KYC of the applicant and KYB documents of a company partner, with what still blocks activation.
export async function partnerKyb(partner) {
  const [docs, kyc] = await Promise.all([
    query(
      "select id, doc_type, file_uri, file_name, status, note, reviewed_by, reviewed_at, created_at from partner_documents where partner_id = $1 order by created_at desc",
      [partner.id]
    ),
    queryOne("select data->>'kyc_status' as kyc from records where entity = 'ClientProfile' and created_by_id = $1 limit 1", [partner.user_id]),
  ]);
  const documents = docs.map((doc) => ({ ...doc, created_at: isoOf(doc.created_at), reviewed_at: isoOf(doc.reviewed_at) }));
  const entityType = partner.application?.entity_type === "company" ? "company" : "individual";
  const kycStatus = kyc?.kyc ?? "not_started";
  return { entityType, kycStatus, documents, ...partnerRequirements({ entityType, kycStatus, documents }) };
}

export async function applyAsPartner(user, application) {
  if (user.role === "admin") throw fail("Les comptes de l'équipe ne peuvent pas devenir partenaires.", 403);
  const existing = await partnerByUser(user.id);
  if (existing) return existing;
  const config = await getPartnerConfig();
  let master = null;
  if (application.master_code) {
    master = await partnerByCode(application.master_code);
    if (!master || master.status !== "active" || !master.can_recruit || master.user_id === user.id) master = null;
  }
  // Automatic activation only when nothing is missing: an individual whose KYC is already approved.
  const kyc = await queryOne("select data->>'kyc_status' as kyc from records where entity = 'ClientProfile' and created_by_id = $1 limit 1", [user.id]);
  const ready = application.entity_type !== "company" && kyc?.kyc === "approved";
  const status = config.auto_approve_partners && ready ? "active" : "pending";
  let row = null;
  for (let attempt = 0; attempt < 5 && !row; attempt += 1) {
    row = await queryOne(
      `insert into partners (user_id, code, kind, status, parent_id, application, approved_at, approved_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict do nothing returning *`,
      [
        user.id,
        newCode(),
        application.kind === "affiliate" ? "affiliate" : "ib",
        status,
        master?.id ?? null,
        JSON.stringify({ ...application, master_code: master?.code ?? null, applied_at: new Date().toISOString() }),
        status === "active" ? new Date().toISOString() : null,
        status === "active" ? "auto" : null,
      ]
    );
    if (!row) {
      const again = await partnerByUser(user.id);
      if (again) return again;
    }
  }
  if (!row) throw fail("Impossible de créer votre espace partenaire. Réessayez.", 500);
  await logEvent(row.id, "partner.applied", { kind: row.kind, master: master?.code ?? null, status }, { actor: user });
  await audit(user, "partner.applied", row.id, { code: row.code, master: master?.id ?? null });
  await crm("partner.applied", { client_id: user.id, partner: partnerPayload(row) });
  if (status === "active") {
    await notify(user.id, {
      title: "Espace partenaire activé",
      message: `Votre code partenaire ${row.code} est actif : partagez votre lien pour commencer.`,
      severity: "success",
      email: true,
    });
  }
  return row;
}

export const partnerPayload = (row) => ({
  id: row.id,
  code: row.code,
  kind: row.kind,
  status: row.status,
  level: row.level ?? null,
  master_id: row.parent_id ?? null,
  can_recruit: row.can_recruit,
  eligible: row.eligible,
});

// ── attribution ──────────────────────────────────────────────────────────────────────────────────────────
// Called once, right after the client account is created. The client row's primary key makes it final: a
// client can never be attributed twice or moved to another partner by a later link.
export async function attributeReferral(clientId, { code, source = "link", ip = null } = {}) {
  const partner = await partnerByCode(code);
  if (!partner || partner.status !== "active" || partner.user_id === clientId) return null;
  const signupIp = ip && ip !== "unknown" ? String(ip).slice(0, 64) : null;
  const row = await queryOne(
    `insert into partner_referrals (client_id, partner_id, master_id, source, signup_ip, evaluated_at)
     values ($1, $2, $3, $4, $5, now()) on conflict (client_id) do nothing returning *`,
    [clientId, partner.id, partner.parent_id ?? null, source === "code" ? "code" : "link", signupIp]
  );
  if (!row) return null;
  await logEvent(partner.id, "referral.attributed", { source: row.source }, { clientId });
  await notify(partner.user_id, {
    title: "Nouveau client inscrit",
    message: "Un client vient de s'inscrire avec votre lien partenaire. Il sera qualifié après KYC, dépôt et premier trade réel.",
    severity: "info",
    email: false,
  });
  await crm("partner.client_attributed", { client_id: clientId, partner: { id: partner.id, code: partner.code }, source: row.source });
  return row;
}

// ── qualification ────────────────────────────────────────────────────────────────────────────────────────
const normEmail = (email) => {
  const [local = "", domain = ""] = String(email ?? "").toLowerCase().split("@");
  const base = local.replace(/\+.*$/, "");
  return `${domain === "gmail.com" || domain === "googlemail.com" ? base.replace(/\./g, "") : base}@${domain === "googlemail.com" ? "gmail.com" : domain}`;
};
const NORM_EMAIL_SQL = `(case when split_part(lower(email), '@', 2) in ('gmail.com', 'googlemail.com')
    then replace(regexp_replace(split_part(lower(email), '@', 1), '\\+.*$', ''), '.', '') || '@gmail.com'
    else regexp_replace(split_part(lower(email), '@', 1), '\\+.*$', '') || '@' || split_part(lower(email), '@', 2) end)`;

// Reads the client's confirmed records and returns the checks and fraud flags.
async function assess(referral, partner, config) {
  const q = config.qualification;
  const [client, profile, deposit, trade] = await Promise.all([
    queryOne("select id, email, role, disabled, created_date from app_users where id = $1", [referral.client_id]),
    queryOne("select data from records where entity = 'ClientProfile' and created_by_id = $1 limit 1", [referral.client_id]),
    queryOne(
      `select id, data->>'reference' as reference, (data->>'credited_amount')::numeric as amount, updated_date
         from records
        where entity = 'PaymentOrder' and created_by_id = $1 and data->>'type' = 'deposit' and data->>'status' = 'completed'
          and coalesce((data->>'credited_amount')::numeric, 0) >= $2
        order by updated_date asc limit 1`,
      [referral.client_id, q.min_deposit]
    ),
    queryOne(
      `select id, data->>'symbol' as symbol, (data->>'lots')::numeric as lots, data->>'opened_at' as opened_at
         from records
        where entity = 'Position' and created_by_id = $1 and coalesce(data->>'account_type', 'real') <> 'demo'
          and coalesce((data->>'lots')::numeric, 0) >= $2 and ($3 or data->>'bot_id' is null)
        order by created_date asc limit 1`,
      [referral.client_id, q.min_trade_lots, q.count_bot_trades]
    ),
  ]);
  const p = profile?.data ?? {};
  const checks = {
    attribution: Boolean(partner),
    kyc: p.kyc_status === "approved",
    deposit: Boolean(deposit),
    trade: Boolean(trade),
    deposit_ref: deposit?.reference ?? null,
    trade_id: trade?.id ?? null,
  };
  const flags = [];
  let reject = null;
  if (!client) reject = "client_missing";
  else if (client.role === "admin") reject = "internal";
  else if (partner && client.id === partner.user_id) reject = "self_referral";
  if (client && (client.disabled || (p.account_status && p.account_status !== "active"))) flags.push("account_restricted");

  // Fraud and duplicate checks only matter once the client is about to qualify (fewer queries otherwise).
  if (!reject && checks.kyc && checks.deposit && checks.trade) {
    const [partnerIps, burst, sameId, samePhone, sameEmail] = await Promise.all([
      referral.signup_ip
        ? query("select distinct ip from sessions where user_id = $1 and ip is not null and ip <> 'unknown'", [partner.user_id])
        : Promise.resolve([]),
      referral.signup_ip
        ? queryOne(
            `select count(*)::int as n from partner_referrals
              where partner_id = $1 and signup_ip = $2 and created_at between $3::timestamptz - interval '24 hours' and $3::timestamptz + interval '24 hours'`,
            [referral.partner_id, referral.signup_ip, referral.created_at]
          )
        : Promise.resolve({ n: 0 }),
      p.id_number
        ? queryOne(
            `select count(*)::int as n from records where entity = 'ClientProfile' and created_by_id <> $1
               and upper(regexp_replace(data->>'id_number', '\\s', '', 'g')) = upper(regexp_replace($2, '\\s', '', 'g'))`,
            [referral.client_id, String(p.id_number)]
          )
        : Promise.resolve({ n: 0 }),
      p.phone
        ? queryOne(
            `select count(*)::int as n from partner_referrals r join records pr on pr.entity = 'ClientProfile' and pr.created_by_id = r.client_id
              where r.partner_id = $1 and r.client_id <> $2
                and regexp_replace(pr.data->>'phone', '\\D', '', 'g') = regexp_replace($3, '\\D', '', 'g')
                and length(regexp_replace($3, '\\D', '', 'g')) >= 6`,
            [referral.partner_id, referral.client_id, String(p.phone)]
          )
        : Promise.resolve({ n: 0 }),
      queryOne(`select count(*)::int as n from app_users where id <> $1 and ${NORM_EMAIL_SQL} = $2`, [referral.client_id, normEmail(client.email)]),
    ]);
    if (referral.signup_ip && partnerIps.some((row) => row.ip === referral.signup_ip)) flags.push("same_ip_as_partner");
    if ((burst?.n ?? 0) > q.max_signups_per_ip) flags.push("ip_burst");
    if ((sameId?.n ?? 0) > 0) flags.push("duplicate_identity");
    if ((samePhone?.n ?? 0) > 0) flags.push("duplicate_phone");
    if ((sameEmail?.n ?? 0) > 0) flags.push("duplicate_email");
  }
  const expired =
    q.window_days > 0 && client && Date.now() - new Date(client.created_date).getTime() > q.window_days * 86_400_000;
  return { checks, flags, reject, expired, deposit, trade };
}

// Re-evaluates one referred client. Idempotent: the status flips to "qualified" with a conditional update, so
// repeated deposits, trades or concurrent events can never produce a second qualification.
export async function evaluateReferral(clientId, { trigger = "event", force = false } = {}) {
  const referral = await queryOne("select * from partner_referrals where client_id = $1", [clientId]);
  if (!referral) return null;
  if (!["attributed", "review"].includes(referral.status)) return referral;
  if (referral.status === "review" && !force) return referral;
  const [partner, config] = await Promise.all([partnerById(referral.partner_id), getPartnerConfig()]);
  const { checks, flags, reject, expired } = await assess(referral, partner, config);
  const cleared = new Set(referral.checks?.cleared_flags ?? []);
  const open = flags.filter((flag) => !cleared.has(flag));
  const stamp = { ...checks, cleared_flags: [...cleared], trigger, partner_active: partner?.status === "active" };

  if (reject) {
    const row = await queryOne(
      `update partner_referrals set status = 'rejected', checks = $2, flags = $3, review_note = $4, evaluated_at = now(), updated_at = now()
        where client_id = $1 and status in ('attributed', 'review') returning *`,
      [clientId, JSON.stringify(stamp), JSON.stringify([reject]), reject]
    );
    if (row) await logEvent(referral.partner_id, "referral.rejected", { reason: reject }, { clientId });
    return row ?? referral;
  }
  const complete = checks.kyc && checks.deposit && checks.trade;
  if (!complete) {
    if (expired) {
      const row = await queryOne(
        `update partner_referrals set status = 'rejected', checks = $2, review_note = 'window_expired', evaluated_at = now(), updated_at = now()
          where client_id = $1 and status = 'attributed' returning *`,
        [clientId, JSON.stringify(stamp)]
      );
      if (row) await logEvent(referral.partner_id, "referral.expired", { window_days: config.qualification.window_days }, { clientId });
      return row ?? referral;
    }
    await query("update partner_referrals set checks = $2, flags = $3, evaluated_at = now(), updated_at = now() where client_id = $1", [
      clientId,
      JSON.stringify(stamp),
      JSON.stringify(open),
    ]);
    return { ...referral, checks: stamp };
  }
  if (open.length) {
    const row = await queryOne(
      `update partner_referrals set status = 'review', checks = $2, flags = $3, evaluated_at = now(), updated_at = now()
        where client_id = $1 and status in ('attributed', 'review') returning *`,
      [clientId, JSON.stringify(stamp), JSON.stringify(open)]
    );
    if (row && referral.status !== "review") await logEvent(referral.partner_id, "referral.flagged", { flags: open }, { clientId });
    return row ?? referral;
  }
  // The partner must be active and its account eligible at the moment of qualification.
  if (partner?.status !== "active") {
    await query("update partner_referrals set checks = $2, evaluated_at = now() where client_id = $1", [clientId, JSON.stringify(stamp)]);
    return referral;
  }

  const month = monthOf();
  const qualificationId = `QE-${month.slice(0, 7).replace("-", "")}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const row = await queryOne(
    `update partner_referrals
        set status = 'qualified', qualification_id = $2, qualified_at = now(), qualified_month = $3::date,
            checks = $4, flags = '[]'::jsonb, evaluated_at = now(), updated_at = now()
      where client_id = $1 and status in ('attributed', 'review') and qualification_id is null
      returning *`,
    [clientId, qualificationId, month, JSON.stringify(stamp)]
  );
  if (!row) return referral;
  await logEvent(
    referral.partner_id,
    "referral.qualified",
    { qualification_id: qualificationId, month, deposit: checks.deposit_ref, trade: checks.trade_id, trigger },
    { clientId }
  );
  await audit({ email: "système" }, "partner.qualified", referral.partner_id, { client: clientId, qualification_id: qualificationId });
  const summary = await recomputeMonth(referral.partner_id, month);
  await notify(partner.user_id, {
    title: "Nouveau trader qualifié",
    message: `Un client parrainé est qualifié (${qualificationId}). Ce mois-ci : ${summary?.qualified ?? 1} trader(s) qualifié(s), commission estimée $${round2(summary?.net ?? 0).toFixed(2)}.`,
    severity: "success",
    email: false,
  });
  await crm("partner.client_qualified", {
    client_id: clientId,
    partner: { id: partner.id, code: partner.code },
    qualification_id: qualificationId,
    month,
  });
  return row;
}

// ── monthly cohort ───────────────────────────────────────────────────────────────────────────────────────
// Recomputes an open month from the qualified referrals: level reached, rate applied to the whole cohort,
// Master IB share and override. The parent's row is recomputed too (its override depends on its Sub-IBs).
export async function recomputeMonth(partnerId, month, { cascade = true } = {}) {
  const [partner, config, current] = await Promise.all([
    partnerById(partnerId),
    getPartnerConfig(),
    queryOne("select * from partner_months where partner_id = $1 and month = $2::date", [partnerId, month]),
  ]);
  if (!partner || (current && current.status !== "open")) return current;
  const counts = await queryOne(
    `select count(*)::int as qualified, count(*) filter (where master_id is not null)::int as with_master
       from partner_referrals where partner_id = $1 and status = 'qualified' and qualified_month = $2::date`,
    [partnerId, month]
  );
  const qualified = counts?.qualified ?? 0;
  const level = levelFor(config.levels, qualified);
  const rate = level?.rate ?? 0;
  const gross = round2(qualified * rate);
  // Sub-IB: the master's share comes out of this acquisition budget (total never above gross).
  const pct = partner.parent_id ? Math.min(Math.max(Number(partner.master_share_pct) || 0, 0), 100) : 0;
  const masterShare = round2((counts?.with_master ?? 0) * rate * (pct / 100));
  const overrideRow = await queryOne(
    `select coalesce(sum(m.master_share), 0) as total from partner_months m join partners s on s.id = m.partner_id
      where s.parent_id = $1 and m.month = $2::date`,
    [partnerId, month]
  );
  const override = round2(overrideRow?.total ?? 0);
  const net = round2(gross - masterShare + override);
  const previous = current?.level ?? null;
  const peak = [current?.peak_level, level?.key]
    .map((key) => levelByKey(config.levels, key))
    .filter(Boolean)
    .sort((a, b) => b.min - a.min)[0];

  const row = await queryOne(
    `insert into partner_months (partner_id, month, qualified, level, peak_level, rate, gross, master_share, override, net, updated_at)
     values ($1, $2::date, $3, $4, $5, $6, $7, $8, $9, $10, now())
     on conflict (partner_id, month) do update
       set qualified = excluded.qualified, level = excluded.level, peak_level = excluded.peak_level, rate = excluded.rate,
           gross = excluded.gross, master_share = excluded.master_share, override = excluded.override, net = excluded.net, updated_at = now()
       where partner_months.status = 'open'
     returning *`,
    [partnerId, month, qualified, level?.key ?? null, peak?.key ?? null, rate, gross, masterShare, override, net]
  );

  if (row && (level?.key ?? null) !== previous) {
    const from = levelByKey(config.levels, previous);
    await logEvent(partnerId, "level.changed", { month, from: previous, to: level?.key ?? null, qualified, rate });
    await audit({ email: "système" }, "partner.level", partnerId, { month, from: previous, to: level?.key ?? null, qualified });
    if (month === monthOf()) await query("update partners set level = $2, updated_at = now() where id = $1", [partnerId, level?.key ?? null]);
    if (level && (!from || level.min > from.min)) {
      await notify(partner.user_id, {
        title: `Nouveau niveau : ${level.name}`,
        message: `Avec ${qualified} trader(s) qualifié(s) ce mois-ci, tous vos traders du mois sont désormais rémunérés $${rate} chacun.`,
        severity: "success",
        email: true,
        highlight: { label: "Commission estimée du mois", value: `$${net.toFixed(2)}` },
      });
    }
    await crm("partner.level_changed", { client_id: partner.user_id, partner: partnerPayload(partner), month, from: previous, to: level?.key ?? null, qualified });
  }
  if (cascade && partner.parent_id) await recomputeMonth(partner.parent_id, month, { cascade: false });
  return row;
}

// ── closing, reconciliation, validation ─────────────────────────────────────────────────────────────────
// A qualified client stays paid only if the confirmed deposit is still completed and the client is neither
// disabled nor restricted. Anything else is reversed (journaled), never silently dropped.
async function reconcileReferrals(partnerId, month, config) {
  const rows = await query(
    "select * from partner_referrals where partner_id = $1 and status = 'qualified' and qualified_month = $2::date",
    [partnerId, month]
  );
  const reversed = [];
  for (const referral of rows) {
    const [client, deposit] = await Promise.all([
      queryOne(
        `select u.disabled, p.data->>'account_status' as account_status from app_users u
           left join records p on p.entity = 'ClientProfile' and p.created_by_id = u.id where u.id = $1 limit 1`,
        [referral.client_id]
      ),
      queryOne(
        `select 1 from records where entity = 'PaymentOrder' and created_by_id = $1 and data->>'type' = 'deposit'
           and data->>'status' = 'completed' and coalesce((data->>'credited_amount')::numeric, 0) >= $2 limit 1`,
        [referral.client_id, config.qualification.min_deposit]
      ),
    ]);
    const reason = !client ? "client_missing" : !deposit ? "deposit_reversed" : client.disabled ? "client_disabled" : null;
    if (!reason) continue;
    const row = await queryOne(
      `update partner_referrals set status = 'reversed', review_note = $2, updated_at = now()
        where client_id = $1 and status = 'qualified' returning client_id`,
      [referral.client_id, reason]
    );
    if (row) {
      reversed.push({ client_id: referral.client_id, reason });
      await logEvent(partnerId, "referral.reversed", { reason, month, qualification_id: referral.qualification_id }, { clientId: referral.client_id });
    }
  }
  return reversed;
}

export async function closeMonth(month, { actor = null, limit = 50 } = {}) {
  if (month >= monthOf()) throw fail("Un mois ne peut être clôturé qu'une fois terminé.");
  const config = await getPartnerConfig();
  // Sub-IBs first, then everyone else: a master's override is final only once its subs are reconciled.
  const rows = await query(
    `select m.partner_id from partner_months m join partners p on p.id = m.partner_id
      where m.month = $1::date and m.status = 'open'
      order by (p.parent_id is null), m.partner_id limit $2`,
    [month, limit]
  );
  const closed = [];
  for (const { partner_id: partnerId } of rows) {
    await reconcileReferrals(partnerId, month, config);
    await recomputeMonth(partnerId, month);
  }
  for (const { partner_id: partnerId } of rows) {
    const partner = await partnerById(partnerId);
    const final = await recomputeMonth(partnerId, month, { cascade: false });
    const clients = await query(
      "select client_id, qualification_id, qualified_at from partner_referrals where partner_id = $1 and status = 'qualified' and qualified_month = $2::date order by qualified_at",
      [partnerId, month]
    );
    const level = levelByKey(config.levels, final?.level);
    const statement = {
      month,
      partner: { id: partner.id, code: partner.code },
      qualified: final?.qualified ?? 0,
      level: level?.name ?? null,
      rate: Number(final?.rate ?? 0),
      gross: Number(final?.gross ?? 0),
      master_share: Number(final?.master_share ?? 0),
      master_share_pct: partner.parent_id ? Number(partner.master_share_pct) : 0,
      override: Number(final?.override ?? 0),
      net: Number(final?.net ?? 0),
      qualifications: clients.map((row) => ({ id: row.qualification_id, at: row.qualified_at })),
      config_version: config.version,
      closed_by: actor?.email ?? "système",
    };
    const done = await queryOne(
      `update partner_months set status = 'closed', statement = $3, closed_at = now(), updated_at = now()
        where partner_id = $1 and month = $2::date and status = 'open' returning *`,
      [partnerId, month, JSON.stringify(statement)]
    );
    if (!done) continue;
    if (statement.net !== 0) {
      await query(
        `insert into partner_ledger (partner_id, entry_key, bucket, amount, kind, month, ref, note, actor_id, actor_email)
         values ($1, $2, 'pending', $3, 'month_close', $4::date, $5, $6, $7, $8) on conflict (entry_key) do nothing`,
        [partnerId, `close:${partnerId}:${month}`, statement.net, month, `STM-${month.slice(0, 7)}-${partner.code}`, `Relevé ${month.slice(0, 7)}`, actor?.id ?? null, actor?.email ?? "système"]
      );
    }
    await logEvent(partnerId, "month.closed", statement, { actor });
    closed.push(partnerId);
    if (statement.net > 0 || statement.qualified > 0) {
      await notify(partner.user_id, {
        title: `Relevé CPA ${month.slice(0, 7)}`,
        message: `Mois clôturé : ${statement.qualified} trader(s) qualifié(s), niveau ${statement.level ?? "—"}, commission $${statement.net.toFixed(2)} en validation.`,
        severity: "info",
        email: true,
        rows: [
          ["Traders qualifiés", String(statement.qualified)],
          ["Niveau", statement.level ?? "—"],
          ["Commission par trader", `$${statement.rate.toFixed(2)}`],
          ["Commission nette", `$${statement.net.toFixed(2)}`],
        ],
      });
    }
    await crm("partner.month_closed", { client_id: partner.user_id, partner: partnerPayload(partner), statement: { ...statement, qualifications: undefined } });
  }
  if (actor) await audit(actor, "partner.month_close", month, { partners: closed.length });
  return { month, closed: closed.length, remaining: Math.max(rows.length - closed.length, 0) };
}

export async function validateMonth(partnerId, month, { actor = null } = {}) {
  const [partner, row, config] = await Promise.all([
    partnerById(partnerId),
    queryOne("select * from partner_months where partner_id = $1 and month = $2::date", [partnerId, month]),
    getPartnerConfig(),
  ]);
  if (!row || row.status !== "closed") throw fail("Ce relevé n'est pas en attente de validation.");
  if (!partner || partner.status !== "active" || !partner.eligible) throw fail("Partenaire suspendu ou non éligible : validation bloquée.");
  // Second reconciliation pass before money becomes withdrawable: a reversal now is booked as a correction.
  const reversed = await reconcileReferrals(partnerId, month, config);
  const perTrader = Number(row.rate ?? 0) * (1 - (partner.parent_id ? Number(partner.master_share_pct) / 100 : 0));
  const correction = round2(-reversed.length * perTrader);
  const amount = round2(Number(row.net) + correction);
  const statements = [];
  const actorId = actor?.id ?? null;
  const actorEmail = actor?.email ?? "système";
  if (correction !== 0) {
    statements.push([
      `insert into partner_ledger (partner_id, entry_key, bucket, amount, kind, month, note, actor_id, actor_email)
       values ($1, $2, 'pending', $3, 'reconciliation', $4::date, $5, $6, $7) on conflict (entry_key) do nothing`,
      [partnerId, `reconcile:${partnerId}:${month}`, correction, month, `${reversed.length} qualification(s) annulée(s) au rapprochement`, actorId, actorEmail],
    ]);
  }
  if (amount !== 0) {
    statements.push(
      [
        `insert into partner_ledger (partner_id, entry_key, bucket, amount, kind, month, note, actor_id, actor_email)
         values ($1, $2, 'pending', $3, 'validation', $4::date, 'Validation du relevé', $5, $6) on conflict (entry_key) do nothing`,
        [partnerId, `validate-out:${partnerId}:${month}`, -amount, month, actorId, actorEmail],
      ],
      [
        `insert into partner_ledger (partner_id, entry_key, bucket, amount, kind, month, note, actor_id, actor_email)
         values ($1, $2, 'available', $3, 'validation', $4::date, 'Validation du relevé', $5, $6) on conflict (entry_key) do nothing`,
        [partnerId, `validate-in:${partnerId}:${month}`, amount, month, actorId, actorEmail],
      ]
    );
  }
  statements.push([
    `update partner_months set status = 'validated', validated_at = now(), updated_at = now(),
            statement = coalesce(statement, '{}'::jsonb) || jsonb_build_object('validated_amount', $3::numeric, 'reversed_at_validation', $4::jsonb)
      where partner_id = $1 and month = $2::date and status = 'closed'`,
    [partnerId, month, amount, JSON.stringify(reversed)],
  ]);
  await transaction(statements);
  await logEvent(partnerId, "month.validated", { month, amount, reversed }, { actor });
  if (actor) await audit(actor, "partner.month_validate", partnerId, { month, amount });
  if (amount > 0) {
    await notify(partner.user_id, {
      title: "Commission disponible",
      message: `Votre commission CPA de ${month.slice(0, 7)} ($${amount.toFixed(2)}) est validée et disponible au retrait.`,
      severity: "success",
      email: true,
    });
  }
  return { amount, reversed: reversed.length };
}

// ── wallet ───────────────────────────────────────────────────────────────────────────────────────────────
export async function walletOf(partnerId) {
  const [buckets, open] = await Promise.all([
    query("select bucket, coalesce(sum(amount), 0) as total from partner_ledger where partner_id = $1 group by bucket", [partnerId]),
    queryOne("select coalesce(sum(net), 0) as total from partner_months where partner_id = $1 and status = 'open'", [partnerId]),
  ]);
  const by = Object.fromEntries(buckets.map((row) => [row.bucket, round2(row.total)]));
  return {
    estimated: round2(open?.total ?? 0),
    pending: by.pending ?? 0,
    available: by.available ?? 0,
    processing: by.processing ?? 0,
    paid: by.paid ?? 0,
  };
}

export async function requestWithdrawal(user, amount) {
  const partner = await partnerByUser(user.id);
  if (!partner || partner.status !== "active") throw fail("Espace partenaire inactif.", 403);
  if (!partner.eligible) throw fail("Vos commissions sont suspendues : contactez le service partenaires.", 403);
  if (partner.beneficiary_status !== "verified" || !partner.beneficiary) {
    throw fail("Ajoutez un compte bénéficiaire et attendez sa vérification avant de demander un retrait.");
  }
  const config = await getPartnerConfig();
  amount = round2(amount);
  if (!(amount >= config.min_withdrawal)) throw fail(`Montant minimum de retrait : $${config.min_withdrawal}.`);
  const kyc = await queryOne("select data->>'kyc_status' as kyc from records where entity = 'ClientProfile' and created_by_id = $1 limit 1", [user.id]);
  if (kyc?.kyc !== "approved") throw fail("Votre vérification d'identité (KYC) doit être validée avant un retrait de commissions.");

  const id = crypto.randomUUID();
  // The advisory lock serialises withdrawals of one partner; the balance is read after it, in the same
  // transaction, and the insert only happens if the available balance covers the amount.
  const results = await transaction([
    ["select pg_advisory_xact_lock(hashtext($1))", [`partner-wallet:${partner.id}`]],
    [
      `with balance as (select coalesce(sum(amount), 0) as total from partner_ledger where partner_id = $1 and bucket = 'available')
       insert into partner_withdrawals (id, partner_id, amount, beneficiary)
       select $2::text, $1::text, $3::numeric, $4::jsonb from balance where balance.total >= $3::numeric returning id`,
      [partner.id, id, amount, JSON.stringify(partner.beneficiary)],
    ],
    [
      `insert into partner_ledger (partner_id, entry_key, bucket, amount, kind, ref, note, actor_id, actor_email)
       select $1::text, x.key, x.bucket, x.amount, 'withdrawal_request', $2::text, 'Demande de retrait', $4::text, $5::text
         from (values ('wd-hold-out:' || $2::text, 'available', -$3::numeric), ('wd-hold-in:' || $2::text, 'processing', $3::numeric)) as x(key, bucket, amount)
        where exists (select 1 from partner_withdrawals where id = $2::text)
       on conflict (entry_key) do nothing`,
      [partner.id, id, amount, user.id, user.email],
    ],
  ]);
  if (!results[1]?.length) throw fail("Solde disponible insuffisant.");
  await logEvent(partner.id, "withdrawal.requested", { id, amount }, { actor: user });
  await audit(user, "partner.withdrawal_request", id, { amount });
  await notify(user.id, {
    title: "Demande de retrait reçue",
    message: `Votre demande de retrait de commissions de $${amount.toFixed(2)} est transmise au service financier.`,
    severity: "info",
    email: true,
  });
  await crm("partner.withdrawal_requested", { client_id: user.id, partner: partnerPayload(partner), withdrawal: { id, amount } });
  return { id, amount };
}

const TRANSITIONS = {
  under_review: ["pending"],
  approved: ["pending", "under_review"],
  processing: ["approved"],
  paid: ["processing", "approved"],
  rejected: ["pending", "under_review", "approved", "processing"],
};

export async function moveWithdrawal(id, status, { actor, reference = "", note = "" }) {
  const from = TRANSITIONS[status];
  if (!from) throw fail("Statut inconnu.");
  if (status === "paid" && !reference.trim()) throw fail("La référence du paiement est obligatoire.");
  if (status === "rejected" && !note.trim()) throw fail("Indiquez le motif du refus.");
  const current = await queryOne("select * from partner_withdrawals where id = $1", [id]);
  if (!current) throw fail("Retrait introuvable.", 404);
  if (!from.includes(current.status)) throw fail("Ce retrait a déjà changé de statut : rechargez la page.", 409);
  const amount = Number(current.amount);
  const statements = [
    [
      `update partner_withdrawals set status = $2, reference = coalesce(nullif($3, ''), reference), note = coalesce(nullif($4, ''), note),
              decided_by = $5, updated_at = now()
        where id = $1 and status = any($6::text[])`,
      [id, status, reference.trim(), note.trim(), actor.email, from],
    ],
  ];
  const ledger = (key, bucket, value, kind) => [
    `insert into partner_ledger (partner_id, entry_key, bucket, amount, kind, ref, note, actor_id, actor_email)
     select $1::text, $2::text, $3::text, $4::numeric, $5::text, $6::text, $7::text, $8::text, $9::text
      where exists (select 1 from partner_withdrawals where id = $6::text and status = $10::text)
     on conflict (entry_key) do nothing`,
    [current.partner_id, key, bucket, value, kind, id, note || reference || null, actor.id, actor.email, status],
  ];
  if (status === "paid") {
    statements.push(ledger(`wd-paid-out:${id}`, "processing", -amount, "withdrawal_paid"), ledger(`wd-paid-in:${id}`, "paid", amount, "withdrawal_paid"));
  } else if (status === "rejected") {
    statements.push(
      ledger(`wd-back-out:${id}`, "processing", -amount, "withdrawal_rejected"),
      ledger(`wd-back-in:${id}`, "available", amount, "withdrawal_rejected")
    );
  }
  await transaction(statements);
  const after = await queryOne("select * from partner_withdrawals where id = $1", [id]);
  if (after?.status !== status) throw fail("Ce retrait a déjà changé de statut : rechargez la page.", 409);
  const partner = await partnerById(current.partner_id);
  await logEvent(current.partner_id, `withdrawal.${status}`, { id, amount, reference, note }, { actor });
  await audit(actor, `partner.withdrawal_${status}`, id, { amount, reference, note });
  const LABEL = { under_review: "en revue", approved: "approuvé", processing: "en cours de paiement", paid: "payé", rejected: "refusé" };
  await notify(partner.user_id, {
    title: `Retrait de commissions ${LABEL[status]}`,
    message:
      status === "paid"
        ? `Votre retrait de $${amount.toFixed(2)} a été payé. Référence : ${reference}.`
        : status === "rejected"
          ? `Votre retrait de $${amount.toFixed(2)} a été refusé (${note}). Le montant est recrédité sur votre solde disponible.`
          : `Votre retrait de $${amount.toFixed(2)} est ${LABEL[status]}.`,
    severity: status === "rejected" ? "warning" : status === "paid" ? "success" : "info",
    email: true,
  });
  await crm("partner.withdrawal_updated", { client_id: partner.user_id, partner: partnerPayload(partner), withdrawal: { id, amount, status, reference } });
  return after;
}

// ── adjustments ─────────────────────────────────────────────────────────────────────────────────────────
export async function decideAdjustment(id, approve, { actor, note = "" }) {
  const adjustment = await queryOne("select * from partner_adjustments where id = $1", [id]);
  if (!adjustment || adjustment.status !== "pending") throw fail("Ajustement déjà traité.", 409);
  if (adjustment.requested_by === actor.id) throw fail("Un ajustement doit être approuvé par une autre personne que son auteur.", 403);
  const status = approve ? "approved" : "rejected";
  const statements = [
    [
      `update partner_adjustments set status = $2, decided_by = $3, decided_email = $4, decided_at = now(), decision_note = $5
        where id = $1 and status = 'pending'`,
      [id, status, actor.id, actor.email, note],
    ],
  ];
  if (approve) {
    statements.push([
      `insert into partner_ledger (partner_id, entry_key, bucket, amount, kind, ref, note, actor_id, actor_email)
       select $1::text, $2::text, $3::text, $4::numeric, 'adjustment', $5::text, $6::text, $7::text, $8::text
        where exists (select 1 from partner_adjustments where id = $9::text and status = 'approved')
       on conflict (entry_key) do nothing`,
      [adjustment.partner_id, `adj:${id}`, adjustment.bucket, adjustment.amount, adjustment.reference, adjustment.reason, actor.id, actor.email, id],
    ]);
  }
  await transaction(statements);
  if (approve && adjustment.client_id && Number(adjustment.amount) < 0) {
    // A reversal for a given client also ends that client's qualification (journaled).
    const row = await queryOne(
      "update partner_referrals set status = 'reversed', review_note = $2, updated_at = now() where client_id = $1 and status = 'qualified' returning qualified_month",
      [adjustment.client_id, `adjustment:${adjustment.reference}`]
    );
    if (row) {
      await logEvent(adjustment.partner_id, "referral.reversed", { reason: "adjustment", reference: adjustment.reference }, { actor, clientId: adjustment.client_id });
      const month = row.qualified_month instanceof Date ? row.qualified_month.toISOString().slice(0, 10) : String(row.qualified_month).slice(0, 10);
      await recomputeMonth(adjustment.partner_id, month);
    }
  }
  await logEvent(adjustment.partner_id, `adjustment.${status}`, { id, amount: Number(adjustment.amount), bucket: adjustment.bucket, reference: adjustment.reference, note }, { actor });
  await audit(actor, `partner.adjustment_${status}`, id, { amount: Number(adjustment.amount), partner: adjustment.partner_id });
  return { status };
}

// ── configuration versions ───────────────────────────────────────────────────────────────────────────────
export async function decideConfig(id, approve, { actor, note = "" }) {
  const row = await queryOne("select * from partner_config where id = $1", [id]);
  if (!row || row.status !== "pending") throw fail("Version déjà traitée.", 409);
  if (row.proposed_by === actor.id) throw fail("Une nouvelle grille doit être approuvée par un autre super administrateur.", 403);
  if (approve) {
    await transaction([
      ["update partner_config set status = 'superseded' where status = 'active'", []],
      [
        "update partner_config set status = 'active', decided_by = $2, decided_email = $3, decided_at = now(), note = coalesce(nullif($4, ''), note) where id = $1 and status = 'pending'",
        [id, actor.id, actor.email, note],
      ],
    ]);
  } else {
    await query(
      "update partner_config set status = 'rejected', decided_by = $2, decided_email = $3, decided_at = now(), note = coalesce(nullif($4, ''), note) where id = $1 and status = 'pending'",
      [id, actor.id, actor.email, note]
    );
  }
  forgetPartnerConfig();
  await logEvent(null, approve ? "config.activated" : "config.rejected", { version: Number(id), note }, { actor });
  await audit(actor, approve ? "partner.config_activate" : "partner.config_reject", String(id), {});
  if (approve) {
    // New rates apply to the current open month at once (the month's cohort is recomputed).
    const month = monthOf();
    const open = await query("select partner_id from partner_months where month = $1::date and status = 'open' order by partner_id", [month]);
    for (const { partner_id: partnerId } of open) await recomputeMonth(partnerId, month, { cascade: false });
  }
  return { status: approve ? "active" : "rejected" };
}

// ── background sweep ─────────────────────────────────────────────────────────────────────────────────────
// Safety net behind the event hooks: closes finished months, validates statements whose hold period is over,
// and re-evaluates referred clients that are still in progress. Bounded per run (Worker subrequest budget).
export async function sweepPartners() {
  const summary = { closed: 0, validated: 0, evaluated: 0 };
  const current = monthOf();
  const due = await query("select distinct month from partner_months where status = 'open' and month < $1::date order by month limit 2", [current]);
  for (const { month } of due) {
    const key = month instanceof Date ? month.toISOString().slice(0, 10) : String(month).slice(0, 10);
    const result = await closeMonth(key, { limit: 10 });
    summary.closed += result.closed;
  }
  const config = await getPartnerConfig();
  const validations = await query(
    `select m.partner_id, m.month from partner_months m join partners p on p.id = m.partner_id
      where m.status = 'closed' and p.status = 'active' and p.eligible and m.closed_at < now() - make_interval(days => $1)
      order by m.closed_at limit 5`,
    [config.validation_days]
  );
  for (const row of validations) {
    const key = row.month instanceof Date ? row.month.toISOString().slice(0, 10) : String(row.month).slice(0, 10);
    try {
      await validateMonth(row.partner_id, key);
      summary.validated += 1;
    } catch (error) {
      console.error("partner_validate", row.partner_id, key, error?.message ?? error);
    }
  }
  const pending = await query(
    `select client_id from partner_referrals where status = 'attributed'
      and (evaluated_at is null or evaluated_at < now() - interval '30 minutes') order by evaluated_at nulls first limit 10`
  );
  for (const { client_id: clientId } of pending) {
    await evaluateReferral(clientId, { trigger: "sweep" }).catch((error) => console.error("partner_eval", clientId, error?.message ?? error));
    summary.evaluated += 1;
  }
  return summary;
}

// Events that can change a referred client's qualification.
export const QUALIFYING_EVENTS = new Set(["kyc.approved", "deposit.completed", "trade.first", "trade.opened", "client.updated"]);
