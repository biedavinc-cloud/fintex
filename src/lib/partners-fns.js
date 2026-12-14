// Partner portal (IB / affiliate): application, CPA dashboard, beneficiary account and commission withdrawals.
// A partner only ever reads its own data; referred clients are shown masked (no amounts, no contact details).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { levelByKey, levelFor, monthOf, nextLevel, round2 } from "@/lib/partners";

const fail = (message, status = 400) => Object.assign(new Error(message), { status });

async function server() {
  const [engine, db, email] = await Promise.all([import("@/lib/partners.server"), import("@/lib/db.server"), import("@/lib/email.server")]);
  return { ...engine, ...db, appUrl: email.appUrl, linkTo: email.linkTo };
}

const day = (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : value ? String(value).slice(0, 10) : null);
const iso = (value) => (value instanceof Date ? value.toISOString() : value ?? null);

function maskName(name, email) {
  const parts = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length) return `${parts[0]}${parts[1] ? ` ${parts[1][0].toUpperCase()}.` : ""}`;
  const [local = "", domain = ""] = String(email ?? "").split("@");
  return `${local.slice(0, 2)}•••@${domain}`;
}

// Public programme terms (levels, rates, minimum withdrawal) for the partners page.
export const getPartnerProgram = createServerFn({ method: "GET" }).handler(async () => {
  const { getPartnerConfig } = await import("@/lib/partners.server");
  const config = await getPartnerConfig();
  return { levels: config.levels, min_withdrawal: config.min_withdrawal, min_deposit: config.qualification.min_deposit, validation_days: config.validation_days };
});

export const getPartnerPortal = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const { partnerByUser, getPartnerConfig, walletOf, query, queryOne, linkTo, partnerKyb } = await server();
    const user = context.user;
    const config = await getPartnerConfig();
    const program = { levels: config.levels, min_withdrawal: config.min_withdrawal, min_deposit: config.qualification.min_deposit, validation_days: config.validation_days, min_trade_lots: config.qualification.min_trade_lots };
    if (user.role === "admin") return { staff: true, program, partner: null };
    const partner = await partnerByUser(user.id);
    if (!partner) return { program, partner: null };
    const kyb = await partnerKyb(partner);
    if (partner.status !== "active") {
      return {
        program,
        kyb,
        partner: { code: partner.code, status: partner.status, kind: partner.kind, entity_type: kyb.entityType, company: partner.application?.company ?? null },
      };
    }

    const month = monthOf();
    const [wallet, current, months, referrals, withdrawals, ledger, events, subs, parent, kyc] = await Promise.all([
      walletOf(partner.id),
      queryOne("select * from partner_months where partner_id = $1 and month = $2::date", [partner.id, month]),
      query("select * from partner_months where partner_id = $1 order by month desc limit 24", [partner.id]),
      query(
        `select r.client_id, r.status, r.checks, r.source, r.qualification_id, r.qualified_at, r.qualified_month, r.created_at,
                u.full_name, u.email, p.data->>'full_name' as profile_name, p.data->>'country' as country
           from partner_referrals r join app_users u on u.id = r.client_id
           left join records p on p.entity = 'ClientProfile' and p.created_by_id = r.client_id
          where r.partner_id = $1 order by r.created_at desc limit 200`,
        [partner.id]
      ),
      query("select id, amount, status, reference, note, created_at, updated_at from partner_withdrawals where partner_id = $1 order by created_at desc limit 50", [partner.id]),
      query("select id, bucket, amount, kind, month, ref, note, created_at from partner_ledger where partner_id = $1 order by id desc limit 60", [partner.id]),
      query("select kind, data, created_at from partner_events where partner_id = $1 and kind in ('level.changed', 'month.closed', 'month.validated') order by id desc limit 20", [partner.id]),
      partner.can_recruit
        ? query(
            `select s.id, s.code, s.status, s.master_share_pct, s.created_at, u.full_name,
                    coalesce(m.qualified, 0) as qualified, m.level, coalesce(m.master_share, 0) as master_share
               from partners s join app_users u on u.id = s.user_id
               left join partner_months m on m.partner_id = s.id and m.month = $2::date
              where s.parent_id = $1 order by s.created_at desc`,
            [partner.id, month]
          )
        : Promise.resolve([]),
      partner.parent_id ? queryOne("select code from partners where id = $1", [partner.parent_id]) : Promise.resolve(null),
      queryOne("select data->>'kyc_status' as kyc from records where entity = 'ClientProfile' and created_by_id = $1 limit 1", [user.id]),
    ]);

    const qualified = Number(current?.qualified ?? 0);
    const level = levelFor(config.levels, qualified);
    const next = nextLevel(config.levels, qualified);
    const link = await linkTo(`/r/${partner.code}`);
    return {
      program,
      partner: {
        code: partner.code,
        kind: partner.kind,
        status: partner.status,
        eligible: partner.eligible,
        eligibility_note: partner.eligible ? null : partner.eligibility_note,
        can_recruit: partner.can_recruit,
        master_code: parent?.code ?? null,
        master_share_pct: partner.parent_id ? Number(partner.master_share_pct) : 0,
        clicks: Number(partner.clicks ?? 0),
        created_at: iso(partner.created_at),
        beneficiary: partner.beneficiary,
        beneficiary_status: partner.beneficiary_status,
        kyc_approved: kyc?.kyc === "approved",
      },
      links: {
        referral: link,
        site: await linkTo(`/?ref=${partner.code}`),
        recruit: partner.can_recruit ? await linkTo(`/partenaires?master=${partner.code}`) : null,
      },
      month: {
        month,
        qualified,
        level: level ?? null,
        rate: level?.rate ?? 0,
        gross: Number(current?.gross ?? 0),
        master_share: Number(current?.master_share ?? 0),
        override: Number(current?.override ?? 0),
        net: Number(current?.net ?? 0),
        next: next ? { ...next, missing: next.min - qualified } : null,
        peak: levelByKey(config.levels, current?.peak_level) ?? null,
      },
      wallet,
      history: months.map((row) => ({
        month: day(row.month),
        qualified: Number(row.qualified),
        level: levelByKey(config.levels, row.level)?.name ?? null,
        rate: Number(row.rate),
        gross: Number(row.gross),
        master_share: Number(row.master_share),
        override: Number(row.override),
        net: Number(row.net),
        status: row.status,
        validated_amount: row.statement?.validated_amount ?? null,
      })),
      referrals: referrals.map((row) => ({
        id: row.client_id.slice(0, 8),
        name: maskName(row.profile_name || row.full_name, row.email),
        country: row.country ?? "",
        status: row.status,
        source: row.source,
        stages: { kyc: Boolean(row.checks?.kyc), deposit: Boolean(row.checks?.deposit), trade: Boolean(row.checks?.trade) },
        qualification_id: row.qualification_id,
        qualified_at: iso(row.qualified_at),
        registered_at: iso(row.created_at),
      })),
      funnel: {
        registered: referrals.length,
        kyc: referrals.filter((row) => row.checks?.kyc).length,
        deposit: referrals.filter((row) => row.checks?.deposit).length,
        qualified: referrals.filter((row) => row.status === "qualified").length,
      },
      withdrawals: withdrawals.map((row) => ({ ...row, amount: Number(row.amount), created_at: iso(row.created_at), updated_at: iso(row.updated_at) })),
      ledger: ledger.map((row) => ({ ...row, id: String(row.id), amount: Number(row.amount), month: day(row.month), created_at: iso(row.created_at) })),
      levelHistory: events.map((row) => ({ kind: row.kind, data: row.data, created_at: iso(row.created_at) })),
      subs: subs.map((row) => ({
        code: row.code,
        name: maskName(row.full_name, ""),
        status: row.status,
        master_share_pct: Number(row.master_share_pct),
        qualified: Number(row.qualified),
        level: levelByKey(config.levels, row.level)?.name ?? null,
        your_share: round2(row.master_share),
        joined_at: iso(row.created_at),
      })),
    };
  });

export const applyPartner = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z
      .object({
        kind: z.enum(["ib", "affiliate"]),
        entity_type: z.enum(["individual", "company"]),
        company: z.string().trim().max(120).optional(),
        registration_number: z.string().trim().max(60).optional(),
        incorporation_country: z.string().trim().max(60).optional(),
        registered_address: z.string().trim().max(240).optional(),
        beneficial_owners: z.string().trim().max(400).optional(),
        website: z.string().trim().max(200).optional(),
        channels: z.string().trim().min(3).max(400),
        audience: z.string().trim().max(400).optional(),
        country: z.string().trim().max(60).optional(),
        master_code: z.string().trim().max(16).optional(),
        pep: z.enum(["no", "yes"]),
        sanctions_confirmed: z.literal(true),
        marketing_confirmed: z.literal(true),
        accept_terms: z.literal(true),
      })
      .superRefine((value, ctx) => {
        if (value.entity_type !== "company") return;
        for (const key of ["company", "registration_number", "incorporation_country", "registered_address", "beneficial_owners"]) {
          if (!value[key] || value[key].length < 2) ctx.addIssue({ code: "custom", path: [key], message: "Informations de la société incomplètes." });
        }
      })
  )
  .handler(async ({ data, context }) => {
    const { applyAsPartner } = await server();
    const { accept_terms: _accepted, ...application } = data;
    const row = await applyAsPartner(context.user, { ...application, terms_accepted_at: new Date().toISOString() });
    return { status: row.status, code: row.code };
  });

const TRON = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;

export const savePartnerBeneficiary = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.discriminatedUnion("method", [
      z.object({ method: z.literal("usdt_trc20"), address: z.string().trim().regex(TRON, "Adresse TRC20 invalide") }),
      z.object({
        method: z.literal("bank"),
        holder: z.string().trim().min(2).max(120),
        bank: z.string().trim().min(2).max(120),
        iban: z.string().trim().min(8).max(40),
        swift: z.string().trim().max(15).optional(),
        country: z.string().trim().max(60).optional(),
      }),
    ])
  )
  .handler(async ({ data, context }) => {
    const { partnerByUser, query, logEvent, audit } = await server();
    const partner = await partnerByUser(context.user.id);
    if (!partner || partner.status !== "active") throw fail("Espace partenaire inactif.", 403);
    const open = await query("select 1 from partner_withdrawals where partner_id = $1 and status not in ('paid', 'rejected') limit 1", [partner.id]);
    if (open.length) throw fail("Un retrait est en cours : le compte bénéficiaire ne peut pas changer avant son traitement.");
    const beneficiary = { ...data, submitted_at: new Date().toISOString() };
    // Any change sends the account back to verification by the finance desk.
    await query("update partners set beneficiary = $2, beneficiary_status = 'pending', updated_at = now() where id = $1", [partner.id, JSON.stringify(beneficiary)]);
    await logEvent(partner.id, "beneficiary.submitted", { method: data.method }, { actor: context.user });
    await audit(context.user, "partner.beneficiary", partner.id, { method: data.method });
    return { ok: true };
  });

export const requestPartnerWithdrawal = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ amount: z.number().positive().max(1_000_000) }))
  .handler(async ({ data, context }) => {
    const { requestWithdrawal } = await server();
    return requestWithdrawal(context.user, data.amount);
  });

// KYB document of a company partner (file already uploaded to the private store under the user's prefix).
export const uploadPartnerDocument = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      doc_type: z.enum(["incorporation", "company_address", "registry", "ubo_id", "license", "other"]),
      file_uri: z.string().min(1).max(500),
      file_name: z.string().min(1).max(160),
    })
  )
  .handler(async ({ data, context }) => {
    const { partnerByUser, queryOne, logEvent, audit } = await server();
    if (!data.file_uri.startsWith(`r2://kyc/${context.user.id}/`)) throw fail("Fichier invalide. Envoyez à nouveau le document.");
    const partner = await partnerByUser(context.user.id);
    if (!partner || !["pending", "active"].includes(partner.status)) throw fail("Espace partenaire inactif.", 403);
    const row = await queryOne(
      "insert into partner_documents (partner_id, doc_type, file_uri, file_name) values ($1, $2, $3, $4) returning id",
      [partner.id, data.doc_type, data.file_uri, data.file_name]
    );
    await logEvent(partner.id, "kyb.document_submitted", { id: row.id, doc_type: data.doc_type }, { actor: context.user });
    await audit(context.user, "partner.kyb_document", partner.id, { doc_type: data.doc_type });
    return { id: row.id };
  });

// Sign-up form: tells the visitor whose code they are using (partner code only, never a name).
export const checkPartnerCode = createServerFn({ method: "GET" })
  .validator(z.object({ code: z.string().trim().max(16) }))
  .handler(async ({ data }) => {
    const { partnerByCode } = await import("@/lib/partners.server");
    const partner = await partnerByCode(data.code);
    return { valid: Boolean(partner && partner.status === "active"), code: partner?.status === "active" ? partner.code : null };
  });

// Sub-IB recruitment link: is this master code able to recruit?
export const checkMasterCode = createServerFn({ method: "GET" })
  .validator(z.object({ code: z.string().trim().max(16) }))
  .handler(async ({ data }) => {
    const { partnerByCode } = await import("@/lib/partners.server");
    const partner = await partnerByCode(data.code);
    return { valid: Boolean(partner && partner.status === "active" && partner.can_recruit), code: partner?.code ?? null };
  });
