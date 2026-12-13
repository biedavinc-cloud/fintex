// Back-office actions shared by the back-office server functions (admin-fns) and the CRM API
// (lib/crm/commands.server.js): same checks, same business rules, same audit trail.
import { loadAccount, round2 } from "@/lib/clients.server";

import { dispatchCrmEvent, getPlatformSettings } from "@/lib/crm.server";
import { notifyUser } from "@/lib/notify.server";

import { audit, queryOne } from "@/lib/db.server";
import { creditDeposit, formatUsd, updateOrderTransaction } from "@/lib/deposits.server";
import { tierOf } from "@/lib/tiers";
import { providerLabel } from "@/lib/psp";

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);

// Back-office access. `roles` narrows an action to some staff functions; a super admin can do everything,
// and an admin account without an explicit staff role counts as "admin".
function assertAdmin(context, roles = null) {
  if (context.user?.role !== "admin") {
    throw Object.assign(new Error("Accès réservé aux administrateurs"), { status: 403 });
  }
  const staffRole = context.user.staff_role ?? "admin";
  if (roles && staffRole !== "super_admin" && !roles.includes(staffRole)) {
    throw Object.assign(new Error("Votre rôle ne permet pas cette action"), { status: 403 });
  }
}

const FINANCE = ["admin", "finance"];
const COMPLIANCE = ["admin", "compliance"];
const DESK = ["admin"];
const SUPPORT = ["admin", "support", "compliance"];

const listUsers = async (service) => asList(await service.entities.User.list("-created_date", 5000));
const byUser = (rows) => new Map(rows.map((row) => [row.created_by_id, row]));

export async function adminReviewKycAction({ data, context }) {
    assertAdmin(context, COMPLIANCE);
    const db = context.getDb();
    const service = db.asServiceRole;
    const doc = await service.entities.KycDocument.get(data.docId);
    const now = new Date().toISOString();

    await service.entities.KycDocument.update(doc.id, {
      status: data.status === "approved" ? "verified" : "rejected",
      rejection_reason: data.status === "rejected" ? data.note ?? "Document illisible" : "",
      reviewed_at: now,
    });

    const [docs, profiles] = await Promise.all([
      asList(await service.entities.KycDocument.filter({ created_by_id: doc.created_by_id })),
      asList(await service.entities.ClientProfile.filter({ created_by_id: doc.created_by_id })),
    ]);
    const profile = profiles[0];
    if (!profile) return { ok: true };

    const anyRejected = docs.some((item) => item.status === "rejected");
    const allVerified = docs.length > 0 && docs.every((item) => item.status === "verified");
    const kyc_status = anyRejected ? "rejected" : allVerified ? "approved" : "pending";

    await service.entities.ClientProfile.update(profile.id, {
      kyc_status,
      kyc_reviewed_at: now,
      kyc_note: data.note ?? "",
    });

    await audit(context.user, `kyc.${data.status}`, doc.id, { client: doc.created_by_id, note: data.note ?? "" });

    if (kyc_status === "approved") {
      await dispatchCrmEvent(db, "kyc.approved", {
      client_id: doc.created_by_id,
        client: { email: profile.email, name: profile.full_name, country: profile.country },
      });
      await notifyUser(db, doc.created_by_id, {
        title: "Vérification d'identité validée",
        message: "Votre dossier KYC est approuvé. Les retraits sont désormais disponibles.",
        category: "kyc",
        severity: "success",
        link: "/verification-kyc",
      });
    } else if (kyc_status === "rejected") {
      await dispatchCrmEvent(db, "kyc.rejected", {
      client_id: doc.created_by_id,
        client: { email: profile.email, name: profile.full_name },
        reason: data.note ?? "",
      });
      await notifyUser(db, doc.created_by_id, {
        title: "Document refusé",
        message: data.note || "Un document transmis n'a pas pu être validé. Merci d'en envoyer un nouveau.",
        category: "kyc",
        severity: "warning",
        link: "/verification-kyc",
      });
    }
    return { ok: true, kyc_status };
  }

export async function adminReviewPaymentAction({ data, context }) {
    assertAdmin(context, FINANCE);
    const db = context.getDb();
    const service = db.asServiceRole;
    const order = await service.entities.PaymentOrder.get(data.orderId);
    const action = data.action ?? (data.status === "rejected" ? "reject" : order.type === "deposit" ? "credit" : "pay");
    const owner = order.created_by_id;
    const now = new Date().toISOString();
    const settings = await getPlatformSettings(db);
    const threshold = Number(settings?.dual_approval_threshold ?? 0);
    const me = context.user.email;

    const needsSecond = (amount) => threshold > 0 && amount >= threshold;
    const firstApproval = async (amount) => {
      if (!needsSecond(amount)) return false;
      if (!order.first_approved_by) {
        await service.entities.PaymentOrder.update(
          order.id,
          { first_approved_by: me, first_approved_at: now, first_credited_amount: data.credited_amount ?? null },
          { where: { status: order.status } }
        );
        await audit(context.user, "payment.first_approval", order.id, { amount });
        return true;
      }
      if (order.first_approved_by === me) {
        throw new Error("Montant au-dessus du seuil de double validation : un autre membre de l'équipe doit confirmer.");
      }
      return false;
    };

    // ---- reject ----------------------------------------------------------------------------------
    if (action === "reject") {
      const allowed = order.type === "deposit" ? ["pending", "awaiting_review"] : ["pending", "approved"];
      if (!allowed.includes(order.status)) throw new Error("Cette opération a déjà été traitée.");
      if (!data.note?.trim()) throw new Error("Indiquez le motif du refus : il est communiqué au client.");
      await service.entities.PaymentOrder.update(
        order.id,
        { status: "rejected", admin_note: data.note.trim(), reviewed_by: me, reviewed_at: now },
        { where: { status: order.status } }
      );
      if (order.type === "withdrawal") {
        const account = await loadAccount(service, owner);
        await service.entities.TradingAccount.increment(account.id, "balance", round2(order.amount));
      }
      await updateOrderTransaction(service, order, "failed", data.note.trim());
      await audit(context.user, "payment.rejected", order.id, { type: order.type, amount: order.amount, client: owner });
      await dispatchCrmEvent(db, order.type === "deposit" ? "deposit.rejected" : "withdrawal.rejected", {
        client_id: owner,
        payment: { id: order.id, reference: order.reference, amount: order.amount, provider: order.provider, reason: data.note.trim() },
      });
      await notifyUser(db, owner, {
        title: order.type === "deposit" ? "Dépôt refusé" : "Retrait refusé",
        message:
          order.type === "deposit"
            ? `Votre dépôt ${order.reference} n'a pas pu être validé. Motif : ${data.note.trim()}`
            : `Votre retrait ${order.reference} a été refusé et $${formatUsd(order.amount)} ont été recrédités sur votre compte. Motif : ${data.note.trim()}`,
        category: "payment",
        severity: "warning",
        link: "/historique-financier",
      });
      return { ok: true, status: "rejected" };
    }

    // ---- credit a deposit ------------------------------------------------------------------------
    if (action === "credit") {
      if (order.type !== "deposit") throw new Error("Action réservée aux dépôts.");
      if (!["pending", "awaiting_review"].includes(order.status)) throw new Error("Cette opération a déjà été traitée.");
      const credited = round2(data.credited_amount ?? order.first_credited_amount ?? order.amount);
      if (credited > round2(order.amount * 1.2)) {
        throw new Error("Le montant crédité dépasse de plus de 20 % le montant annoncé : vérifiez la saisie.");
      }
      if (await firstApproval(credited)) return { ok: true, pendingSecondApproval: true };

      await creditDeposit({ db, order, credited, actor: context.user, note: data.note ?? "", declared: order.amount });
      return { ok: true, status: "completed" };
    }

    // ---- approve a withdrawal (funds already held) ------------------------------------------------
    if (action === "approve") {
      if (order.type !== "withdrawal") throw new Error("Action réservée aux retraits.");
      if (order.status !== "pending") throw new Error("Cette opération a déjà été traitée.");
      if (await firstApproval(order.amount)) return { ok: true, pendingSecondApproval: true };
      await service.entities.PaymentOrder.update(
        order.id,
        { status: "approved", approved_by: me, approved_at: now, internal_note: data.note ?? "" },
        { where: { status: "pending" } }
      );
      await audit(context.user, "payment.approved", order.id, { type: "withdrawal", amount: order.amount, client: owner });
      await dispatchCrmEvent(db, "withdrawal.approved", {
        client_id: owner,
        payment: { id: order.id, reference: order.reference, amount: order.amount, provider: order.provider, approved_by: me },
      });
      await notifyUser(db, owner, {
        title: "Retrait approuvé",
        message: `Votre retrait de $${formatUsd(order.amount)} est approuvé : le paiement vers ${providerLabel(order.provider)} est en cours.`,
        category: "payment",
        severity: "info",
        link: "/historique-financier",
      });
      return { ok: true, status: "approved" };
    }

    // ---- mark a withdrawal as paid ---------------------------------------------------------------
    if (order.type !== "withdrawal") throw new Error("Action réservée aux retraits.");
    if (order.status === "pending" && needsSecond(order.amount)) {
      throw new Error("Ce retrait doit d'abord être approuvé (double validation).");
    }
    if (!["pending", "approved"].includes(order.status)) throw new Error("Cette opération a déjà été traitée.");
    if (!data.payout_ref) throw new Error("Saisissez la référence du paiement envoyé (hash, identifiant PayPal, virement…).");
    await service.entities.PaymentOrder.update(
      order.id,
      {
        status: "completed",
        payout_ref: data.payout_ref,
        paid_by: me,
        paid_at: now,
        approved_by: order.approved_by ?? me,
        approved_at: order.approved_at ?? now,
        reviewed_by: me,
        reviewed_at: now,
      },
      { where: { status: order.status } }
    );
    await updateOrderTransaction(service, order, "completed", `Retrait exécuté · réf. ${data.payout_ref}`);
    await audit(context.user, "payment.paid", order.id, { type: "withdrawal", amount: order.amount, payout_ref: data.payout_ref, client: owner });
    const profiles = asList(await service.entities.ClientProfile.filter({ created_by_id: owner }));
    await dispatchCrmEvent(db, "withdrawal.completed", {
      client_id: owner,
      client: { email: profiles[0]?.email ?? order.client_email, name: profiles[0]?.full_name ?? order.client_name },
      payment: { id: order.id, reference: order.reference, amount: order.amount, provider: order.provider, payout_ref: data.payout_ref },
    });
    await notifyUser(db, owner, {
      title: "Retrait exécuté",
      message: `Votre retrait de $${formatUsd(order.amount)} a été envoyé (réf. ${data.payout_ref}).`,
      category: "payment",
      severity: "success",
      link: "/historique-financier",
    });
    return { ok: true, status: "completed" };
  }

export async function adminSetTierAction({ data, context }) {
    assertAdmin(context, FINANCE);
    const db = context.getDb();
    const service = db.asServiceRole;
    const account = await loadAccount(service, data.userId);
    const tier = tierOf(data.tier);
    if (tierOf(account.tier).key === tier.key) return { tier: tier.name };
    await service.entities.TradingAccount.update(account.id, { tier: tier.name });
    await audit(context.user, "account.tier", account.id, { from: account.tier ?? "Prime", to: tier.name, client: data.userId });
    await dispatchCrmEvent(db, "account.updated", { client_id: data.userId, account: { id: account.id, tier: tier.name } });
    await notifyUser(db, data.userId, {
      title: `Compte ${tier.name}`,
      message: `Le desk a placé votre compte au niveau ${tier.name} : les spreads de ce niveau s'appliquent à vos prochains ordres.`,
      category: "account",
      severity: "info",
      link: "/gestion-compte",
    });
    return { tier: tier.name };
  }

export async function adminCreditAccountAction({ data, context }) {
    assertAdmin(context, FINANCE);
    const db = context.getDb();
    const service = db.asServiceRole;
    // Real and demo are two separate accounts: a demo credit goes to the client's demo account (opened if needed).
    const account = await loadAccount(service, data.userId, data.account_type === "demo" ? "demo" : "real");
    const updated = await service.entities.TradingAccount.increment(account.id, "balance", round2(data.amount), { min: 0 });

    if (data.amount !== 0) {
      await service.entities.Transaction.create({
        created_by_id: data.userId,
        account_id: account.id,
        type: "adjustment",
        amount: round2(data.amount),
        currency: "USD",
        method: data.account_type === "demo" ? "Crédit démo" : "Crédit desk",
        status: "completed",
        reference: `ADM-${Date.now().toString(36).toUpperCase()}`,
        note: data.note || (data.amount > 0 ? "Crédit administrateur" : "Débit administrateur"),
      });
      await notifyUser(db, data.userId, {
        title: data.amount > 0 ? "Compte crédité" : "Compte débité",
        message: `${data.amount > 0 ? "Crédit" : "Débit"} de $${Math.abs(data.amount).toLocaleString("en-US", {
          minimumFractionDigits: 2,
        })} en USD${data.account_type === "demo" ? " sur votre compte démo" : ""}.${
          data.note ? ` Motif : ${data.note}.` : ""
        }`,
        category: "payment",
        severity: data.amount > 0 ? "success" : "warning",
        link: "/historique-financier",
      });
    }
    await audit(context.user, "account.credit", account.id, { client: data.userId, amount: data.amount, account_type: data.account_type ?? null });
    return { balance: updated.balance, account_type: updated.account_type ?? "real" };
  }

export async function adminSetSwapFreeAction({ data, context }) {
    assertAdmin(context, FINANCE);
    const service = context.getDb().asServiceRole;
    const account = await loadAccount(service, data.userId);
    const updated = await service.entities.TradingAccount.update(account.id, { swap_free: data.swap_free });
    await audit(context.user, "account.swap_free", account.id, { client: data.userId, swap_free: data.swap_free });
    await dispatchCrmEvent(null, "account.updated", { client_id: data.userId, account: { id: account.id, swap_free: data.swap_free } });
    await notifyUser(context.getDb(), data.userId, {
      title: data.swap_free ? "Compte sans swap activé" : "Compte sans swap désactivé",
      message: data.swap_free
        ? "Votre compte est désormais sans swap (islamique) : aucun financement overnight n'est prélevé sur vos positions."
        : "Les swaps (financement overnight) s'appliquent de nouveau à vos positions gardées la nuit.",
      category: "account",
      severity: "info",
      link: "/tableau-frais",
    });
    return { swap_free: Boolean(updated.swap_free) };
  }

export async function adminSetClientStatusAction({ data, context }) {
    assertAdmin(context, COMPLIANCE);
    if (data.userId === context.user.id) throw new Error("Vous ne pouvez pas suspendre votre propre compte.");
    const target = await queryOne("select id, role, email from app_users where id = $1", [data.userId]);
    if (!target) throw new Error("Client introuvable");
    if (target.role === "admin") throw new Error("Un membre de l'équipe se retire depuis Équipe & rôles.");
    await queryOne("update app_users set disabled = $2, updated_date = now() where id = $1 returning id", [data.userId, data.disabled]);
    if (data.disabled) {
      const { destroyUserSessions } = await import("@/lib/auth.server");
      await destroyUserSessions(data.userId);
    }
    await audit(context.user, data.disabled ? "client.suspend" : "client.reactivate", data.userId, { reason: data.reason ?? "" });
    await dispatchCrmEvent(null, "client.updated", { client_id: data.userId, status: data.disabled ? "suspended" : "active", reason: data.reason ?? "" });
    return { disabled: data.disabled };
  }

export async function adminAddClientNoteAction({ data, context }) {
    assertAdmin(context);
    const service = context.getDb().asServiceRole;
    const note = await service.entities.ClientNote.create({
      client_id: data.userId,
      text: data.text,
      author_email: context.user.email,
    });
    await audit(context.user, "client.note", data.userId, {});
    await dispatchCrmEvent(null, "note.created", { client_id: data.userId, note: { id: note.id, text: data.text, author: context.user.email } });
    return note;
  }
