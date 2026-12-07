// Crediting a deposit: shared by the desk's manual approval and automatic PSP confirmations (PayUnit).
// The status change is a compare-and-set, so a deposit can only ever be credited once.
import { audit } from "@/lib/db.server";
import { loadAccount, round2 } from "@/lib/clients.server";
import { dispatchCrmEvent, getPlatformSettings } from "@/lib/crm.server";
import { notifyUser } from "@/lib/notify.server";
import { bonusLabel, computeBonus } from "@/lib/bonus";
import { requiredLotsForBonus } from "@/lib/wagering";

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);
export const formatUsd = (value) => Number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export async function updateOrderTransaction(service, order, status, note, amount) {
  const rows = asList(await service.entities.Transaction.filter({ reference: order.reference, created_by_id: order.created_by_id }));
  if (rows[0]) {
    await service.entities.Transaction.update(rows[0].id, { status, note, ...(amount !== undefined ? { amount } : {}) });
  }
}

export async function creditDeposit({ db, order, credited, actor, note = "", declared = order.amount, extra = {} }) {
  const service = db.asServiceRole ?? db;
  const owner = order.created_by_id;
  const now = new Date().toISOString();
  credited = round2(credited);
  await service.entities.PaymentOrder.update(
    order.id,
    {
      status: "completed",
      credited_amount: credited,
      internal_note: note,
      reviewed_by: actor?.email ?? "système",
      reviewed_at: now,
      ...extra,
    },
    { where: { status: order.status } }
  );

  const settings = await getPlatformSettings(db);
  const account = await loadAccount(service, owner);
  const priorDeposits = asList(
    await service.entities.PaymentOrder.filter({ created_by_id: owner, type: "deposit", status: "completed" })
  ).filter((row) => row.id !== order.id);
  const bonus = computeBonus(settings, credited, priorDeposits.length === 0);
  const requiredLots = requiredLotsForBonus(bonus, settings);
  await service.entities.TradingAccount.increment(account.id, "balance", round2(credited + bonus), {
    patch: {
      account_type: "real",
      ...(bonus > 0
        ? {
            bonus_balance: round2(Number(account.bonus_balance ?? 0) + bonus),
            bonus_required_lots: round2(Number(account.bonus_required_lots ?? 0) + requiredLots),
          }
        : {}),
    },
  });
  if (bonus > 0) {
    await service.entities.Transaction.create({
      created_by_id: owner,
      type: "bonus",
      amount: bonus,
      currency: "USD",
      method: "Bonus de bienvenue",
      status: "completed",
      reference: `BON-${order.reference}`,
      note: `Bonus · ${bonusLabel(settings)}`,
    });
    await notifyUser(db, owner, {
      title: "Bonus de bienvenue crédité",
      message: `Votre dépôt est complété par un bonus de $${formatUsd(bonus)} (${bonusLabel(settings)}). Ce bonus devient retirable après ${requiredLots} lot(s) négocié(s).`,
      category: "payment",
      severity: "success",
      link: "/historique-financier",
    });
  }
  const profiles = asList(await service.entities.ClientProfile.filter({ created_by_id: owner }));
  if (profiles[0]) await service.entities.ClientProfile.increment(profiles[0].id, "deposit_total", credited);

  await updateOrderTransaction(service, order, "completed", actor ? "Dépôt validé par le desk" : "Paiement confirmé par le prestataire", credited);
  await audit(actor ?? { email: "système" }, "payment.completed", order.id, { type: "deposit", amount: credited, declared, client: owner });
  await dispatchCrmEvent(db, "deposit.completed", {
    client: { email: profiles[0]?.email ?? order.client_email, name: profiles[0]?.full_name ?? order.client_name },
    payment: { reference: order.reference, amount: credited, provider: order.provider },
  });
  await notifyUser(db, owner, {
    title: "Dépôt crédité",
    message:
      credited === round2(declared)
        ? `Votre dépôt de $${formatUsd(credited)} a été crédité sur votre compte.`
        : `Votre dépôt ${order.reference} a été crédité de $${formatUsd(credited)} (montant reçu, annoncé : $${formatUsd(declared)}).`,
    category: "payment",
    severity: "success",
    link: "/historique-financier",
  });
}

// Re-reads a PayUnit payment from PayUnit and credits it when it succeeded for the expected amount.
// Called by the notification webhook, by the client on return from the checkout, and by the cron sweep.
export async function confirmPayunitOrder(db, order) {
  const { payunitStatus } = await import("@/lib/payunit.server");
  if (order.provider !== "payunit" || order.type !== "deposit" || !order.psp_transaction_id) return order.status;
  if (!["pending", "awaiting_review"].includes(order.status)) return order.status;
  const service = db.asServiceRole ?? db;
  const result = await payunitStatus(order.psp_transaction_id);
  if (result.status === "SUCCESS") {
    if (!(Math.abs(result.amount - Number(order.amount_xaf)) <= 1) || result.currency !== "XAF") {
      await service.entities.PaymentOrder.update(
        order.id,
        {
          status: "awaiting_review",
          psp_status: "SUCCESS",
          internal_note: `PayUnit : ${result.amount} ${result.currency} reçus pour ${order.amount_xaf} XAF attendus — à vérifier.`,
          declared_at: new Date().toISOString(),
        },
        { where: { status: order.status } }
      ).catch(() => null);
      return "awaiting_review";
    }
    await creditDeposit({
      db,
      order,
      credited: order.amount,
      actor: null,
      note: `PayUnit ${result.gateway ?? ""} · ${result.amount} XAF`.trim(),
      extra: { psp_status: "SUCCESS", external_ref: result.providerRef || order.psp_transaction_id, psp_gateway: result.gateway },
    }).catch((error) => {
      if (error?.status !== 409) throw error;
    });
    return "completed";
  }
  if (result.status === "FAILED" || result.status === "CANCELLED") {
    const note = result.status === "FAILED" ? "Paiement PayUnit échoué" : "Paiement PayUnit annulé";
    await service.entities.PaymentOrder.update(
      order.id,
      { status: "cancelled", psp_status: result.status, admin_note: note },
      { where: { status: order.status } }
    ).catch(() => null);
    await updateOrderTransaction(service, order, "failed", note);
    return "cancelled";
  }
  return order.status;
}
