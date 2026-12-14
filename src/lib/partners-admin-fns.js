// Back-office: partner CPA commission management. Roles: compliance reviews partners and suspicious
// acquisitions, finance runs closings, validations, withdrawals and adjustments, super admins change the scale
// (approved by a second super admin). Every decision is journaled (partner_events + audit_log).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { levelByKey, monthOf, normalizeConfig, round2 } from "@/lib/partners";

const fail = (message, status = 400) => Object.assign(new Error(message), { status });

function assertStaff(context, roles = null) {
  if (context.user?.role !== "admin") throw fail("Accès réservé aux administrateurs", 403);
  const staffRole = context.user.staff_role ?? "admin";
  if (roles && staffRole !== "super_admin" && !roles.includes(staffRole)) throw fail("Votre rôle ne permet pas cette action", 403);
}
const VIEW = ["admin", "finance", "compliance"];
const COMPLIANCE = ["admin", "compliance"];
const FINANCE = ["admin", "finance"];

async function server() {
  const [engine, db] = await Promise.all([import("@/lib/partners.server"), import("@/lib/db.server")]);
  return { ...engine, ...db };
}

const day = (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : value ? String(value).slice(0, 10) : null);
const iso = (value) => (value instanceof Date ? value.toISOString() : value ?? null);
const ID = z.string().trim().min(1).max(64);
const MONTH = z.string().regex(/^\d{4}-\d{2}-01$/);

export const adminPartnersOverview = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    assertStaff(context, VIEW);
    const { query, getPartnerConfig } = await server();
    const month = monthOf();
    const config = await getPartnerConfig({ fresh: true });
    const [partners, counts, configs, months] = await Promise.all([
      query(
        `select p.id, p.code, p.kind, p.status, p.parent_id, p.can_recruit, p.master_share_pct, p.eligible, p.eligibility_note,
                p.beneficiary_status, p.beneficiary, p.clicks, p.created_at, p.application, u.email, u.full_name,
                parent.code as parent_code,
                coalesce(m.qualified, 0) as qualified, m.level, coalesce(m.net, 0) as estimated,
                (select count(*) from partner_referrals r where r.partner_id = p.id)::int as referrals,
                (select coalesce(sum(amount), 0) from partner_ledger l where l.partner_id = p.id and l.bucket = 'pending') as pending,
                (select coalesce(sum(amount), 0) from partner_ledger l where l.partner_id = p.id and l.bucket = 'available') as available,
                (select coalesce(sum(amount), 0) from partner_ledger l where l.partner_id = p.id and l.bucket = 'paid') as paid
           from partners p join app_users u on u.id = p.user_id
           left join partners parent on parent.id = p.parent_id
           left join partner_months m on m.partner_id = p.id and m.month = $1::date
          order by p.created_at desc limit 500`,
        [month]
      ),
      query(
        `select
           (select count(*) from partners where status = 'pending')::int as applications,
           (select count(*) from partner_referrals where status = 'review')::int as reviews,
           (select count(*) from partner_withdrawals where status not in ('paid', 'rejected'))::int as withdrawals,
           (select count(*) from partner_adjustments where status = 'pending')::int as adjustments,
           (select count(*) from partners where beneficiary_status = 'pending')::int as beneficiaries,
           (select count(*) from partner_months where status = 'closed')::int as to_validate,
           (select count(*) from partner_referrals where status = 'qualified' and qualified_month = $1::date)::int as qualified_month`,
        [month]
      ),
      query("select id, config, status, note, proposed_by, proposed_email, decided_email, decided_at, created_at from partner_config order by id desc limit 10"),
      query(
        `select month, status, count(*)::int as partners, sum(qualified)::int as qualified, coalesce(sum(net), 0) as net
           from partner_months group by month, status order by month desc, status limit 36`
      ),
    ]);
    return {
      month,
      staffRole: context.user.staff_role ?? "admin",
      userId: context.user.id,
      config,
      counts: counts[0],
      configs: configs.map((row) => ({ ...row, id: String(row.id), created_at: iso(row.created_at), decided_at: iso(row.decided_at) })),
      months: months.map((row) => ({ ...row, month: day(row.month), net: round2(row.net) })),
      partners: partners.map((row) => ({
        ...row,
        master_share_pct: Number(row.master_share_pct),
        clicks: Number(row.clicks),
        qualified: Number(row.qualified),
        level: levelByKey(config.levels, row.level)?.name ?? null,
        estimated: round2(row.estimated),
        pending: round2(row.pending),
        available: round2(row.available),
        paid: round2(row.paid),
        created_at: iso(row.created_at),
      })),
    };
  });

export const adminPartnerQueues = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(z.object({ status: z.enum(["review", "attributed", "qualified", "rejected", "reversed", "all"]).default("review") }))
  .handler(async ({ data, context }) => {
    assertStaff(context, VIEW);
    const { query } = await server();
    const [referrals, withdrawals, adjustments] = await Promise.all([
      query(
        `select r.*, u.email as client_email, u.full_name as client_name, p.code as partner_code, pu.email as partner_email
           from partner_referrals r join app_users u on u.id = r.client_id join partners p on p.id = r.partner_id
           join app_users pu on pu.id = p.user_id
          where ($1 = 'all' or r.status = $1) order by r.updated_at desc limit 300`,
        [data.status]
      ),
      query(
        `select w.*, p.code as partner_code, u.email as partner_email from partner_withdrawals w
           join partners p on p.id = w.partner_id join app_users u on u.id = p.user_id
          order by (w.status in ('paid', 'rejected')), w.created_at desc limit 200`
      ),
      query(
        `select a.*, p.code as partner_code from partner_adjustments a join partners p on p.id = a.partner_id
          order by (a.status <> 'pending'), a.created_at desc limit 200`
      ),
    ]);
    return {
      referrals: referrals.map((row) => ({
        ...row,
        created_at: iso(row.created_at),
        updated_at: iso(row.updated_at),
        qualified_at: iso(row.qualified_at),
        evaluated_at: iso(row.evaluated_at),
        qualified_month: day(row.qualified_month),
      })),
      withdrawals: withdrawals.map((row) => ({ ...row, amount: Number(row.amount), created_at: iso(row.created_at), updated_at: iso(row.updated_at) })),
      adjustments: adjustments.map((row) => ({ ...row, amount: Number(row.amount), created_at: iso(row.created_at), decided_at: iso(row.decided_at) })),
    };
  });

export const adminPartnerDetail = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(z.object({ id: ID }))
  .handler(async ({ data, context }) => {
    assertStaff(context, VIEW);
    const { query, queryOne, walletOf, getPartnerConfig, partnerKyb } = await server();
    const partner = await queryOne(
      "select p.*, u.email, u.full_name, parent.code as parent_code from partners p join app_users u on u.id = p.user_id left join partners parent on parent.id = p.parent_id where p.id = $1",
      [data.id]
    );
    if (!partner) throw fail("Partenaire introuvable", 404);
    const config = await getPartnerConfig();
    const [wallet, months, ledger, events, subs] = await Promise.all([
      walletOf(partner.id),
      query("select * from partner_months where partner_id = $1 order by month desc limit 24", [partner.id]),
      query("select * from partner_ledger where partner_id = $1 order by id desc limit 100", [partner.id]),
      query("select * from partner_events where partner_id = $1 order by id desc limit 100", [partner.id]),
      query("select s.code, s.status, s.master_share_pct, u.email from partners s join app_users u on u.id = s.user_id where s.parent_id = $1", [partner.id]),
    ]);
    const kyb = await partnerKyb(partner);
    return {
      kyb,
      partner: { ...partner, master_share_pct: Number(partner.master_share_pct), clicks: Number(partner.clicks), created_at: iso(partner.created_at), approved_at: iso(partner.approved_at), updated_at: iso(partner.updated_at) },
      wallet,
      months: months.map((row) => ({
        ...row,
        month: day(row.month),
        level: levelByKey(config.levels, row.level)?.name ?? null,
        rate: Number(row.rate),
        gross: Number(row.gross),
        master_share: Number(row.master_share),
        override: Number(row.override),
        net: Number(row.net),
        closed_at: iso(row.closed_at),
        validated_at: iso(row.validated_at),
        updated_at: iso(row.updated_at),
      })),
      ledger: ledger.map((row) => ({ ...row, id: String(row.id), amount: Number(row.amount), month: day(row.month), created_at: iso(row.created_at) })),
      events: events.map((row) => ({ ...row, id: String(row.id), created_at: iso(row.created_at) })),
      subs: subs.map((row) => ({ ...row, master_share_pct: Number(row.master_share_pct) })),
    };
  });

export const adminDecidePartner = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: ID, action: z.enum(["approve", "reject", "suspend", "reactivate"]), note: z.string().trim().max(300).optional() }))
  .handler(async ({ data, context }) => {
    assertStaff(context, COMPLIANCE);
    const { queryOne, logEvent, audit, partnerPayload, partnerById, partnerKyb } = await server();
    if (data.action === "approve" || data.action === "reactivate") {
      const current = await partnerById(data.id);
      if (!current) throw fail("Partenaire introuvable", 404);
      const kyb = await partnerKyb(current);
      if (!kyb.ready) {
        const LABELS = { kyc: "KYC du demandeur", incorporation: "certificat de constitution", registry: "statuts / registre", company_address: "justificatif d'adresse société", ubo_id: "pièces des bénéficiaires effectifs" };
        throw fail(`Activation impossible, éléments non validés : ${kyb.missing.map((key) => LABELS[key] ?? key).join(", ")}.`);
      }
    }
    const FROM = { approve: ["pending"], reject: ["pending"], suspend: ["active"], reactivate: ["suspended", "rejected"] };
    const TO = { approve: "active", reject: "rejected", suspend: "suspended", reactivate: "active" };
    const row = await queryOne(
      `update partners set status = $2, updated_at = now(),
              approved_by = case when $2 = 'active' then $4 else approved_by end,
              approved_at = case when $2 = 'active' then now() else approved_at end
        where id = $1 and status = any($3::text[]) returning *`,
      [data.id, TO[data.action], FROM[data.action], context.user.email]
    );
    if (!row) throw fail("Ce partenaire a déjà changé de statut : rechargez la page.", 409);
    await logEvent(row.id, `partner.${data.action}`, { note: data.note ?? "" }, { actor: context.user });
    await audit(context.user, `partner.${data.action}`, row.id, { note: data.note ?? "" });
    const { notifyUser } = await import("@/lib/notify.server");
    const MESSAGES = {
      approve: { title: "Espace partenaire activé", message: `Votre candidature est acceptée. Votre code partenaire : ${row.code}.`, severity: "success" },
      reject: { title: "Candidature partenaire", message: `Votre candidature n'a pas été retenue${data.note ? ` : ${data.note}` : ""}.`, severity: "warning" },
      suspend: { title: "Espace partenaire suspendu", message: `Votre espace partenaire est suspendu${data.note ? ` : ${data.note}` : ""}.`, severity: "warning" },
      reactivate: { title: "Espace partenaire réactivé", message: "Votre espace partenaire est de nouveau actif.", severity: "success" },
    };
    await notifyUser(null, row.user_id, { ...MESSAGES[data.action], category: "partner", link: "/partenaire", email: true });
    if (data.action === "approve") {
      const { dispatchCrmEvent } = await import("@/lib/crm.server");
      await dispatchCrmEvent(null, "partner.approved", { client_id: row.user_id, partner: partnerPayload(row) });
    }
    return { status: row.status };
  });

export const adminUpdatePartner = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      id: ID,
      kind: z.enum(["ib", "affiliate"]),
      parent_code: z.string().trim().max(16).nullable(),
      can_recruit: z.boolean(),
      master_share_pct: z.number().min(0).max(100),
      eligible: z.boolean(),
      eligibility_note: z.string().trim().max(300).optional(),
    })
  )
  .handler(async ({ data, context }) => {
    assertStaff(context, ["admin"]);
    const { queryOne, query, logEvent, audit, partnerByCode, recomputeMonth } = await server();
    const partner = await queryOne("select * from partners where id = $1", [data.id]);
    if (!partner) throw fail("Partenaire introuvable", 404);
    let parentId = null;
    if (data.parent_code) {
      const parent = await partnerByCode(data.parent_code);
      if (!parent || parent.id === partner.id) throw fail("Code du Master IB introuvable.");
      if (parent.status !== "active" || !parent.can_recruit) throw fail("Ce partenaire n'est pas autorisé à gérer des Sub-IB.");
      if (parent.parent_id) throw fail("Un Sub-IB ne peut pas être Master IB d'un autre partenaire.");
      parentId = parent.id;
    }
    if (parentId && data.can_recruit) throw fail("Un Sub-IB ne peut pas recruter d'autres partenaires.");
    if (data.can_recruit === false && partner.can_recruit) {
      const subs = await query("select 1 from partners where parent_id = $1 limit 1", [partner.id]);
      if (subs.length) throw fail("Ce Master IB a encore des Sub-IB : rattachez-les ailleurs d'abord.");
    }
    if (!data.eligible && !data.eligibility_note) throw fail("Indiquez le motif de la suspension des commissions.");
    await query(
      `update partners set kind = $2, parent_id = $3, can_recruit = $4, master_share_pct = $5, eligible = $6, eligibility_note = $7, updated_at = now()
        where id = $1`,
      [partner.id, data.kind, parentId, data.can_recruit, parentId ? data.master_share_pct : 0, data.eligible, data.eligible ? null : data.eligibility_note]
    );
    const changes = {
      parent: [partner.parent_id, parentId],
      can_recruit: [partner.can_recruit, data.can_recruit],
      master_share_pct: [Number(partner.master_share_pct), parentId ? data.master_share_pct : 0],
      eligible: [partner.eligible, data.eligible],
      kind: [partner.kind, data.kind],
    };
    await logEvent(partner.id, "partner.updated", { changes, note: data.eligibility_note ?? "" }, { actor: context.user });
    await audit(context.user, "partner.update", partner.id, changes);
    // The current month reflects the new arrangement at once (master share / override).
    await recomputeMonth(partner.id, monthOf());
    if (partner.parent_id && partner.parent_id !== parentId) await recomputeMonth(partner.parent_id, monthOf(), { cascade: false });
    return { ok: true };
  });

export const adminReviewPartnerDocument = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: ID, approve: z.boolean(), note: z.string().trim().max(300).optional() }))
  .handler(async ({ data, context }) => {
    assertStaff(context, COMPLIANCE);
    if (!data.approve && !data.note) throw fail("Indiquez le motif du refus.");
    const { queryOne, logEvent, audit } = await server();
    const row = await queryOne(
      `update partner_documents d set status = $2, note = $3, reviewed_by = $4, reviewed_at = now()
         from partners p where d.id = $1 and p.id = d.partner_id and d.status = 'pending'
       returning d.partner_id, d.doc_type, p.user_id`,
      [data.id, data.approve ? "approved" : "rejected", data.note ?? "", context.user.email]
    );
    if (!row) throw fail("Document déjà traité.", 409);
    await logEvent(row.partner_id, data.approve ? "kyb.document_approved" : "kyb.document_rejected", { id: data.id, doc_type: row.doc_type, note: data.note ?? "" }, { actor: context.user });
    await audit(context.user, data.approve ? "partner.kyb_approve" : "partner.kyb_reject", data.id, { doc_type: row.doc_type });
    if (!data.approve) {
      const { notifyUser } = await import("@/lib/notify.server");
      await notifyUser(null, row.user_id, {
        title: "Document partenaire refusé",
        message: `Un document de votre dossier société a été refusé : ${data.note}. Merci d'en envoyer un nouveau.`,
        category: "partner",
        severity: "warning",
        link: "/partenaire",
        email: true,
      });
    }
    return { ok: true };
  });

export const adminVerifyBeneficiary = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: ID, verify: z.boolean(), note: z.string().trim().max(300).optional() }))
  .handler(async ({ data, context }) => {
    assertStaff(context, FINANCE);
    const { queryOne, logEvent, audit } = await server();
    const row = await queryOne(
      `update partners set beneficiary_status = $2, updated_at = now(),
              beneficiary = beneficiary || jsonb_build_object('reviewed_by', $3::text, 'reviewed_at', now()::text, 'review_note', $4::text)
        where id = $1 and beneficiary_status = 'pending' and beneficiary is not null returning user_id`,
      [data.id, data.verify ? "verified" : "rejected", context.user.email, data.note ?? ""]
    );
    if (!row) throw fail("Aucun compte bénéficiaire en attente pour ce partenaire.", 409);
    await logEvent(data.id, data.verify ? "beneficiary.verified" : "beneficiary.rejected", { note: data.note ?? "" }, { actor: context.user });
    await audit(context.user, data.verify ? "partner.beneficiary_verified" : "partner.beneficiary_rejected", data.id, {});
    const { notifyUser } = await import("@/lib/notify.server");
    await notifyUser(null, row.user_id, {
      title: data.verify ? "Compte bénéficiaire vérifié" : "Compte bénéficiaire refusé",
      message: data.verify ? "Vous pouvez demander le retrait de vos commissions disponibles." : `Merci de saisir à nouveau votre compte bénéficiaire${data.note ? ` : ${data.note}` : ""}.`,
      category: "partner",
      severity: data.verify ? "success" : "warning",
      link: "/partenaire",
      email: true,
    });
    return { ok: true };
  });

export const adminReviewReferral = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ clientId: ID, decision: z.enum(["clear", "reject", "reevaluate"]), note: z.string().trim().max(300).optional() }))
  .handler(async ({ data, context }) => {
    assertStaff(context, COMPLIANCE);
    const { queryOne, logEvent, audit, evaluateReferral } = await server();
    const referral = await queryOne("select * from partner_referrals where client_id = $1", [data.clientId]);
    if (!referral) throw fail("Attribution introuvable", 404);
    if (data.decision === "reevaluate") {
      if (!["attributed", "review"].includes(referral.status)) throw fail("Ce client n'est plus en cours de qualification.");
      const row = await evaluateReferral(data.clientId, { trigger: "desk" });
      return { status: row?.status ?? referral.status };
    }
    if (referral.status !== "review") throw fail("Ce client n'est pas en revue conformité.", 409);
    if (!data.note) throw fail("Indiquez le motif de votre décision.");
    if (data.decision === "reject") {
      await queryOne(
        "update partner_referrals set status = 'rejected', review_note = $2, reviewed_by = $3, updated_at = now() where client_id = $1 and status = 'review' returning client_id",
        [data.clientId, data.note, context.user.email]
      );
    } else {
      const cleared = [...new Set([...(referral.checks?.cleared_flags ?? []), ...(referral.flags ?? [])])];
      await queryOne(
        `update partner_referrals set checks = checks || jsonb_build_object('cleared_flags', $2::jsonb), review_note = $3, reviewed_by = $4, updated_at = now()
          where client_id = $1 and status = 'review' returning client_id`,
        [data.clientId, JSON.stringify(cleared), data.note, context.user.email]
      );
    }
    await logEvent(referral.partner_id, `referral.review_${data.decision}`, { flags: referral.flags, note: data.note }, { actor: context.user, clientId: data.clientId });
    await audit(context.user, `partner.referral_${data.decision}`, data.clientId, { partner: referral.partner_id, flags: referral.flags, note: data.note });
    if (data.decision === "clear") {
      const row = await evaluateReferral(data.clientId, { trigger: "compliance", force: true });
      return { status: row?.status ?? "review" };
    }
    return { status: "rejected" };
  });

export const adminCloseMonth = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ month: MONTH }))
  .handler(async ({ data, context }) => {
    assertStaff(context, FINANCE);
    const { closeMonth } = await server();
    return closeMonth(data.month, { actor: context.user, limit: 25 });
  });

export const adminValidateMonth = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ partnerId: ID, month: MONTH }))
  .handler(async ({ data, context }) => {
    assertStaff(context, FINANCE);
    const { validateMonth } = await server();
    return validateMonth(data.partnerId, data.month, { actor: context.user });
  });

export const adminMoveWithdrawal = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      id: ID,
      status: z.enum(["under_review", "approved", "processing", "paid", "rejected"]),
      reference: z.string().trim().max(120).optional(),
      note: z.string().trim().max(300).optional(),
    })
  )
  .handler(async ({ data, context }) => {
    assertStaff(context, FINANCE);
    const { moveWithdrawal } = await server();
    const row = await moveWithdrawal(data.id, data.status, { actor: context.user, reference: data.reference ?? "", note: data.note ?? "" });
    return { status: row.status };
  });

export const adminRequestAdjustment = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      partnerId: ID,
      amount: z.number().min(-1_000_000).max(1_000_000).refine((value) => value !== 0, "Montant nul"),
      bucket: z.enum(["pending", "available"]),
      reason: z.string().trim().min(5).max(300),
      reference: z.string().trim().min(2).max(80),
      clientEmail: z.string().trim().toLowerCase().email().max(160).optional().or(z.literal("")),
    })
  )
  .handler(async ({ data, context }) => {
    assertStaff(context, FINANCE);
    const { queryOne, logEvent, audit } = await server();
    const partner = await queryOne("select id from partners where id = $1", [data.partnerId]);
    if (!partner) throw fail("Partenaire introuvable", 404);
    let clientId = null;
    if (data.clientEmail) {
      const referral = await queryOne(
        "select r.client_id from partner_referrals r join app_users u on u.id = r.client_id where u.email = $1 and r.partner_id = $2",
        [data.clientEmail, partner.id]
      );
      if (!referral) throw fail("Ce client n'est pas attribué à ce partenaire.");
      clientId = referral.client_id;
    }
    const row = await queryOne(
      `insert into partner_adjustments (partner_id, amount, bucket, reason, reference, client_id, requested_by, requested_email)
       values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
      [partner.id, round2(data.amount), data.bucket, data.reason, data.reference, clientId, context.user.id, context.user.email]
    );
    await logEvent(partner.id, "adjustment.requested", { id: row.id, amount: round2(data.amount), bucket: data.bucket, reason: data.reason, reference: data.reference }, { actor: context.user, clientId });
    await audit(context.user, "partner.adjustment_request", row.id, { partner: partner.id, amount: data.amount });
    return { id: row.id };
  });

export const adminDecideAdjustment = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: ID, approve: z.boolean(), note: z.string().trim().max(300).optional() }))
  .handler(async ({ data, context }) => {
    assertStaff(context, FINANCE);
    const { decideAdjustment } = await server();
    return decideAdjustment(data.id, data.approve, { actor: context.user, note: data.note ?? "" });
  });

const LEVEL = z.object({
  key: z.string().trim().regex(/^[a-z0-9_]{2,24}$/),
  name: z.string().trim().min(2).max(40),
  min: z.number().int().min(1).max(100000),
  rate: z.number().min(0).max(10000),
});

export const adminProposeConfig = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      levels: z.array(LEVEL).min(1).max(10),
      qualification: z.object({
        min_deposit: z.number().min(0).max(1e7),
        min_trade_lots: z.number().min(0.01).max(100),
        count_bot_trades: z.boolean(),
        window_days: z.number().int().min(0).max(3650),
        max_signups_per_ip: z.number().int().min(1).max(1000),
      }),
      min_withdrawal: z.number().min(0).max(1e6),
      validation_days: z.number().int().min(0).max(90),
      auto_approve_partners: z.boolean(),
      note: z.string().trim().min(3).max(300),
    })
  )
  .handler(async ({ data, context }) => {
    assertStaff(context, []);
    const { queryOne, logEvent, audit } = await server();
    const { note, ...raw } = data;
    const mins = raw.levels.map((level) => level.min);
    if (new Set(mins).size !== mins.length || new Set(raw.levels.map((level) => level.key)).size !== mins.length) {
      throw fail("Chaque niveau doit avoir un seuil et une clé uniques.");
    }
    const config = normalizeConfig(raw);
    const row = await queryOne(
      "insert into partner_config (config, note, proposed_by, proposed_email) values ($1, $2, $3, $4) returning id",
      [JSON.stringify(config), note, context.user.id, context.user.email]
    );
    await logEvent(null, "config.proposed", { version: Number(row.id), note }, { actor: context.user });
    await audit(context.user, "partner.config_propose", String(row.id), { note });
    return { id: String(row.id) };
  });

export const adminDecideConfig = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().regex(/^\d+$/), approve: z.boolean(), note: z.string().trim().max(300).optional() }))
  .handler(async ({ data, context }) => {
    assertStaff(context, []);
    const { decideConfig } = await server();
    return decideConfig(data.id, data.approve, { actor: context.user, note: data.note ?? "" });
  });

export const adminPartnerJournal = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    assertStaff(context, VIEW);
    const { query } = await server();
    const rows = await query(
      `select e.id, e.kind, e.actor_email, e.data, e.created_at, e.client_id, p.code as partner_code
         from partner_events e left join partners p on p.id = e.partner_id order by e.id desc limit 300`
    );
    return rows.map((row) => ({ ...row, id: String(row.id), created_at: iso(row.created_at) }));
  });

// Commission report: one line per partner and month (statements), for the CSV export.
export const adminCommissionReport = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(z.object({ from: MONTH, to: MONTH }))
  .handler(async ({ data, context }) => {
    assertStaff(context, VIEW);
    const { query, getPartnerConfig } = await server();
    const config = await getPartnerConfig();
    const rows = await query(
      `select m.*, p.code, p.kind, u.email, parent.code as parent_code from partner_months m
         join partners p on p.id = m.partner_id join app_users u on u.id = p.user_id
         left join partners parent on parent.id = p.parent_id
        where m.month between $1::date and $2::date order by m.month desc, m.net desc limit 5000`,
      [data.from, data.to]
    );
    await (await import("@/lib/db.server")).audit(context.user, "partner.report_export", `${data.from}..${data.to}`, { rows: rows.length });
    return rows.map((row) => ({
      month: day(row.month).slice(0, 7),
      code: row.code,
      email: row.email,
      kind: row.kind,
      master: row.parent_code ?? "",
      qualified: Number(row.qualified),
      level: levelByKey(config.levels, row.level)?.name ?? "",
      rate: Number(row.rate),
      gross: Number(row.gross),
      master_share: Number(row.master_share),
      override: Number(row.override),
      net: Number(row.net),
      status: row.status,
      validated_amount: row.statement?.validated_amount ?? "",
    }));
  });
