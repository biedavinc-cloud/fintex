import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { computeNextStep, getDepositState, getProfile, isFunded, loadAccount } from "@/lib/clients.server";
import { dispatchCrmEvent, getPlatformSettings } from "@/lib/crm.server";
import { notifyUser } from "@/lib/notify.server";
import { MIN_DEPOSIT, effectiveMinDeposit, MIN_WITHDRAWAL } from "@/lib/psp";
import { QUESTIONS, riskToleranceFor, scoreAnswers } from "@/lib/questionnaire";
import { normalizePhone } from "@/lib/phone";


const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);

export const getOnboarding = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const db = context.getDb();
    const userId = context.user.id;
    const profile = await getProfile(db, userId, { create: true });
    const account = await loadAccount(db, userId);
    const [docs, orders, depositState, settings] = await Promise.all([
      db.entities.KycDocument.filter({ created_by_id: userId }, { sort: "-created_date", limit: 20 }),
      db.entities.PaymentOrder.filter({ created_by_id: userId }, { sort: "-created_date", limit: 30 }),
      getDepositState(db, userId),
      getPlatformSettings(db),
    ]);
    const minDeposit = effectiveMinDeposit(settings);
    // A balance credited by the desk (demo account, correction) also counts as funded.
    const credited = depositState.completed > 0 || Number(account?.balance ?? 0) > 0;
    const funded = credited || depositState.open;
    return {
      profile,
      account,
      docs: asList(docs),
      orders: asList(orders),
      depositTotal: depositState.completed,
      credited,
      funded,
      nextStep: computeNextStep(profile, funded),
      minDeposit,
      minWithdrawal: Number(settings?.min_withdrawal ?? MIN_WITHDRAWAL),
      disabledProviders: Array.isArray(settings?.disabled_providers) ? settings.disabled_providers : [],
      user: {
        email: context.user.email,
        full_name: context.user.full_name,
        phone: context.user.phone ?? "",
        country: context.user.country ?? "",
      },
    };
  });

export const saveClientProfile = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      full_name: z.string().min(2).max(120),
      phone: z.string().min(6).max(30),
      country: z.string().min(2).max(60),
      nationality: z.string().max(60).optional(),
      city: z.string().max(80).optional(),
      address: z.string().max(200).optional(),
      postal_code: z.string().max(20).optional(),
      date_of_birth: z.string().min(8).max(20),
      occupation: z.string().max(80).optional(),
      employment_status: z.string().max(40).optional(),
      annual_income: z.string().max(40).optional(),
      source_of_funds: z.string().max(40).optional(),
      trading_experience: z.string().max(40).optional(),
    })
  )
  .handler(async ({ data, context }) => {
    const phone = normalizePhone(data.phone, data.country);
    if (!phone.ok) throw new Error(phone.message);
    data = { ...data, phone: phone.e164 };
    const db = context.getDb();
    const profile = await getProfile(db, context.user.id, { create: true });
    const wasComplete = Boolean(profile.full_name && profile.country && profile.phone && profile.date_of_birth);
    const updated = await db.entities.ClientProfile.update(profile.id, {
      ...data,
      email: context.user.email,
      onboarding_step: profile.kyc_status === "not_started" ? "kyc" : profile.onboarding_step,
    });
    if (!wasComplete) {
      await dispatchCrmEvent(db, "client.profile_completed", {
      client_id: context.user.id,
        client: { email: context.user.email, name: data.full_name, country: data.country, phone: data.phone },
      });
    }
    return updated;
  });

export const submitKycDocument = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      doc_type: z.enum(["Carte d'identité nationale", "Passeport", "Permis de conduire", "Titre de séjour", "Justificatif de domicile", "Autre", "Emirates ID"]),
      file_uri: z.string().min(1).max(500),
      file_name: z.string().min(1).max(160),
      id_number: z.string().max(40).optional(),
    })
  )
  .handler(async ({ data, context }) => {
    const db = context.getDb();
    // Only a file this client uploaded (stored under their own prefix) can be attached to their file.
    if (!data.file_uri.startsWith(`r2://kyc/${context.user.id}/`)) throw new Error("Fichier invalide. Envoyez à nouveau le document.");
    const profile = await getProfile(db, context.user.id, { create: true });
    const doc = await db.entities.KycDocument.create({
      doc_type: data.doc_type,
      file_uri: data.file_uri,
      file_name: data.file_name,
      status: "pending",
      uploaded_at: new Date().toISOString(),
    });
    await db.entities.ClientProfile.update(profile.id, {
      kyc_status: "pending",
      kyc_submitted_at: new Date().toISOString(),
      kyc_note: "",
      id_number: data.id_number || profile.id_number,
      onboarding_step: profile.questionnaire_completed ? "deposit" : "questionnaire",
    });
    await dispatchCrmEvent(db, "kyc.submitted", {
      client_id: context.user.id,
      client: { email: context.user.email, name: profile.full_name, country: profile.country },
      document: { type: data.doc_type, file: data.file_name },
    });
    await notifyUser(db, context.user.id, {
      title: "Document reçu",
      message: `${data.doc_type} transmis au desk conformité. Vérification sous 24 h ouvrées.`,
      category: "kyc",
      severity: "info",
      link: "/verification-kyc",
    });
    return doc;
  });

// Identity verification can be postponed: the client can deposit and trade, but no withdrawal is paid before
// the KYC file is approved (checked in createWithdrawalOrder).
export const skipKyc = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const db = context.getDb();
    const profile = await getProfile(db, context.user.id, { create: true });
    if (profile.kyc_status === "approved" || profile.kyc_status === "pending") return { skipped: false };
    await db.asServiceRole.entities.ClientProfile.update(profile.id, { kyc_skipped_at: new Date().toISOString(), onboarding_step: "questionnaire" });
    return { skipped: true };
  });

export const submitQuestionnaire = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ answers: z.array(z.number().int().min(0).max(3)).length(QUESTIONS.length) }))
  .handler(async ({ data, context }) => {
    const db = context.getDb();
    const profile = await getProfile(db, context.user.id, { create: true });
    const score = scoreAnswers(data.answers);
    const updated = await db.entities.ClientProfile.update(profile.id, {
      questionnaire_answers: JSON.stringify(data.answers),
      questionnaire_score: score,
      questionnaire_completed: true,
      risk_tolerance: riskToleranceFor(score),
      onboarding_step: (await isFunded(db, context.user.id)) ? "complete" : "deposit",
    });
    await dispatchCrmEvent(db, "client.profile_completed", {
      client_id: context.user.id,
      client: { email: context.user.email, name: profile.full_name, country: profile.country },
      questionnaire: { score, risk: riskToleranceFor(score) },
    });
    return updated;
  });