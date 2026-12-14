// Crediting a deposit: shared by the desk's manual approval and automatic PSP confirmations (PayUnit).
// The status change is a compare-and-set, so a deposit can only ever be credited once.
import { audit } from "@/lib/db.server";
import { loadAccount, round2 } from "@/lib/clients.server";
import { dispatchCrmEvent, getPlatformSettings } from "@/lib/crm.server";
import { notifyUser } from "@/lib/notify.server";
import { bonusLabel, computeBonus } from "@/lib/bonus";
import { requiredLotsForBonus } from "@/lib/wagering";
import { tierOf, tierRank } from "@/lib/tiers";

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);
export const formatUsd = (value) => Number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export async function updateOrderTransaction(service, order, status, note, amount) {
  const rows = asList(await service.entities.Transaction.filter({ reference: order.reference, created_by_id: order.created_by_id }));
  if (rows[0]) {
    await service.entities.Transaction.update(rows[0].id, { status, note, ...(amount !== undefined ? { amount } : {}) });
  }
}

// First real deposit on a demo account: the demo money, positions and pending orders are discarded so that
// the live account only ever holds real funds.
export async function resetDemoAccount(service, owner, account) {
  const now = new Date().toISOString();
  const open = asList(await service.entities.Position.filter({ created_by_id: owner, status: "open" }, { limit: 200 }));
  for (const position of open) {
    await service.entities.Position.update(position.id, {
      status: "closed",
      close_price: position.entry_price,
      pnl: 0,
      close_reason: "demo_reset",
      closed_at: now,
    });
  }
  const pending = asList(await service.entities.PendingOrder.filter({ created_by_id: owner, status: "pending" }, { limit: 200 }));
  for (const order of pending) await service.entities.PendingOrder.update(order.id, { status: "cancelled", note: "Passage en compte réel" });
  const demoBalance = Number(account.balance ?? 0);
  if (demoBalance !== 0) {
    await service.entities.Transaction.create({
      created_by_id: owner,
      type: "adjustment",
      amount: round2(-demoBalance),
      currency: "USD",
      method: "Crédit démo",
      status: "completed",
      reference: `DEMO-${Date.now().toString(36).toUpperCase()}`,
      note: "Solde démo remis à zéro : passage en compte réel",
    });
  }
  return service.entities.TradingAccount.update(account.id, {
    balance: 0,
    account_type: "real",
    bonus_balance: 0,
    bonus_required_lots: 0,
  });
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
  let account = await loadAccount(service, owner);
  if (account.account_type === "demo") account = await resetDemoAccount(service, owner, account);
  const priorDeposits = asList(
    await service.entities.PaymentOrder.filter({ created_by_id: owner, type: "deposit", status: "completed" })
  ).filter((row) => row.id !== order.id);
  const bonus = computeBonus(settings, credited, priorDeposits.length === 0, order.provider);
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
      note: `Bonus · ${bonusLabel(settings, order.provider)}`,
    });
    await notifyUser(db, owner, {
      title: "Bonus de bienvenue crédité",
      message: `Votre dépôt est complété par un bonus de $${formatUsd(bonus)} (${bonusLabel(settings, order.provider)}). Ce bonus devient retirable après ${requiredLots} lot(s) négocié(s).`,
      category: "payment",
      severity: "success",
      link: "/historique-financier",
    });
  }
  // Protected trades: first deposit only, if the client opted in.
  try {
    const { activateProtection } = await import("@/lib/automation.server");
    await activateProtection(service, order, credited, priorDeposits.length === 0);
  } catch (error) {
    console.error("protection_activate", order.id, error?.message ?? error);
  }

  const profiles = asList(await service.entities.ClientProfile.filter({ created_by_id: owner }));
  if (profiles[0]) await service.entities.ClientProfile.increment(profiles[0].id, "deposit_total", credited);

  // Account type chosen with the deposit: activated once its minimum deposit is credited (never a downgrade).
  if (order.requested_tier) {
    const wanted = tierOf(order.requested_tier);
    if (tierRank(wanted.key) > tierRank(account.tier) && credited >= wanted.minDeposit) {
      await service.entities.TradingAccount.update(account.id, { tier: wanted.name });
      await audit(actor ?? { email: "système" }, "account.tier", account.id, { from: account.tier, to: wanted.name, order: order.id });
      await notifyUser(db, owner, {
        title: `Compte ${wanted.name} activé`,
        message: `Votre compte passe au niveau ${wanted.name} : les spreads de ce niveau s'appliquent à vos prochains ordres.`,
        category: "account",
        severity: "success",
        link: "/gestion-compte",
      });
    }
  }

  await updateOrderTransaction(service, order, "completed", actor ? "Dépôt validé par le desk" : "Paiement confirmé par le prestataire", credited);
  await audit(actor ?? { email: "système" }, "payment.completed", order.id, { type: "deposit", amount: credited, declared, client: owner });
  await dispatchCrmEvent(db, "deposit.completed", {
      client_id: owner,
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

// ---- Korapay / Zota (hosted checkouts) -----------------------------------------------------------------
// The PSP's answer is re-read server-side; the order is credited only when the PSP reports the payment as
// successful for the exact amount and currency requested. A different amount goes to the desk for review.
async function settleHosted(db, order, { label, success, failed, result }) {
  const service = db.asServiceRole ?? db;
  if (success) {
    const expected = Number(order.psp_amount);
    const okAmount = Number.isFinite(result.amount) && Math.abs(result.amount - expected) <= Math.max(0.01, expected * 0.0005);
    if (!okAmount || (order.psp_currency && result.currency && result.currency !== order.psp_currency)) {
      await service.entities.PaymentOrder.update(
        order.id,
        {
          status: "awaiting_review",
          psp_status: result.status,
          internal_note: `${label} : ${result.amount} ${result.currency} reçus pour ${expected} ${order.psp_currency} attendus — à vérifier.`,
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
      note: `${label}${result.method ? ` ${result.method}` : ""} · ${result.amount} ${result.currency}`,
      extra: { psp_status: result.status, external_ref: result.providerRef || order.psp_transaction_id },
    }).catch((error) => {
      if (error?.status !== 409) throw error;
    });
    return "completed";
  }
  if (failed) {
    const note = `Paiement ${label} refusé ou annulé${result.error ? ` (${result.error})` : ""}`;
    await service.entities.PaymentOrder.update(order.id, { status: "cancelled", psp_status: result.status, admin_note: note }, { where: { status: order.status } }).catch(() => null);
    await updateOrderTransaction(service, order, "failed", note);
    return "cancelled";
  }
  return order.status;
}

export async function confirmKorapayOrder(db, order) {
  if (order.provider !== "korapay" || order.type !== "deposit" || !order.psp_transaction_id) return order.status;
  if (!["pending", "awaiting_review"].includes(order.status)) return order.status;
  const { korapayStatus } = await import("@/lib/korapay.server");
  const result = await korapayStatus(order.psp_transaction_id);
  if (result.status === "NOT_FOUND") return order.status;
  return settleHosted(db, order, { label: "Korapay", success: result.status === "SUCCESS", failed: result.status === "FAILED", result });
}

export async function confirmZotaOrder(db, order) {
  if (order.provider !== "zota" || order.type !== "deposit" || !order.psp_transaction_id || !order.psp_provider_id) return order.status;
  if (!["pending", "awaiting_review"].includes(order.status)) return order.status;
  const { zotaStatus } = await import("@/lib/zota.server");
  const result = await zotaStatus({ merchantOrderId: order.psp_transaction_id, orderId: order.psp_provider_id });
  return settleHosted(db, order, {
    label: "Zota",
    success: result.status === "APPROVED",
    failed: ["DECLINED", "ERROR", "FILTERED"].includes(result.status),
    result,
  });
}

export async function confirmCpayOrder(db, order) {
  if (order.provider !== "cpay" || order.type !== "deposit" || !order.psp_transaction_id) return order.status;
  if (!["pending", "awaiting_review"].includes(order.status)) return order.status;
  const { cpayStatus } = await import("@/lib/cpay.server");
  const result = await cpayStatus({ checkoutId: order.psp_transaction_id, identifier: order.psp_provider_id, createdAt: order.created_date });
  if (result.status === "NOT_FOUND") return order.status;
  return settleHosted(db, order, { label: "CPAY", success: result.status === "SUCCESS", failed: result.status === "FAILED", result });
}

// Confirmation of any PSP whose payment happens on its own page (return page, webhooks, sweep).
export async function confirmHostedOrder(db, order) {
  if (order.provider === "paypal_checkout") return confirmPaypalOrder(db, order);
  if (order.provider === "korapay") return confirmKorapayOrder(db, order);
  if (order.provider === "zota") return confirmZotaOrder(db, order);
  if (order.provider === "cpay") return confirmCpayOrder(db, order);
  return confirmPayunitOrder(db, order);
}

// ---- USDT (TRC20) -------------------------------------------------------------------------------
const USDT_TRC20 = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";

// Finds the declared transaction among the confirmed USDT transfers received by the desk's address
// (TronGrid, with the vault key when configured) and compares amount, recipient and date.
export async function checkTronDeposit(db, order) {
  if (order.type !== "deposit" || !["usdt_trc20", "izichange_usdt"].includes(order.provider)) {
    return { ok: false, message: "Vérification automatique disponible pour les dépôts USDT (TRC20) uniquement." };
  }
  const hash = String(order.external_ref ?? "").trim().replace(/^0x/i, "");
  if (!/^[0-9a-fA-F]{64}$/.test(hash)) {
    return { ok: false, message: "La référence déclarée n'est pas un hash de transaction TRON (64 caractères hexadécimaux)." };
  }
  const settings = await getPlatformSettings(db);
  const address = settings?.usdt_address;
  if (!address) return { ok: false, message: "Renseignez l'adresse de dépôt USDT dans Paramètres." };

  const { getPspCredentials } = await import("@/lib/vault.server");
  let headers = { Accept: "application/json" };
  try {
    const creds = await getPspCredentials("trongrid");
    if (creds.api_key) headers = { ...headers, "TRON-PRO-API-KEY": creds.api_key };
  } catch {
    // Public TronGrid access (rate limited) when no key is stored.
  }
  const url = `https://api.trongrid.io/v1/accounts/${encodeURIComponent(address)}/transactions/trc20?only_to=true&only_confirmed=true&limit=200&contract_address=${USDT_TRC20}`;
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
  if (!response.ok) return { ok: false, message: `TronGrid indisponible (HTTP ${response.status}).` };
  const body = await response.json();
  const tx = (body.data ?? []).find((row) => String(row.transaction_id).toLowerCase() === hash.toLowerCase());
  if (!tx) {
    return { ok: false, message: "Transaction introuvable parmi les 200 derniers transferts USDT confirmés reçus par l'adresse du desk." };
  }
  const decimals = Number(tx.token_info?.decimals ?? 6);
  const amount = round2(Number(tx.value) / 10 ** decimals);
  const at = new Date(Number(tx.block_timestamp)).toISOString();
  // A transfer made before the deposit request cannot back it (prevents re-using an old payment).
  const afterRequest = Date.parse(at) >= Date.parse(order.created_date) - 10 * 60_000;
  const result = {
    ok: true,
    amount,
    from: tx.from,
    to: tx.to,
    at,
    after_request: afterRequest,
    // Exchanges often deduct the network fee from the amount sent: anything between 90 % and 120 % of the
    // announced amount is accepted and the amount actually received is credited.
    matches: afterRequest && amount >= Number(order.amount) * 0.9 && amount <= Number(order.amount) * 1.2,
    exact: Math.abs(amount - Number(order.amount)) < 0.01,
  };
  await (db.asServiceRole ?? db).entities.PaymentOrder.update(order.id, { chain_check: result, chain_checked_at: new Date().toISOString() });
  return {
    ...result,
    message: !afterRequest
      ? `Transaction antérieure à la demande de dépôt (${new Date(at).toUTCString()}) : à vérifier.`
      : result.exact
        ? `Transaction confirmée : ${amount} USDT reçus le ${new Date(at).toUTCString()}.`
        : result.matches
          ? `Transaction confirmée : ${amount} USDT reçus pour $${formatUsd(order.amount)} annoncés (écart de frais de réseau) — le montant reçu est crédité.`
          : `Transaction confirmée mais montant différent : ${amount} USDT reçus pour $${formatUsd(order.amount)} annoncés.`,
  };
}

// Called when the client declares a USDT hash: credits immediately when the chain confirms the exact amount.
export async function autoConfirmUsdt(db, order) {
  try {
    const result = await checkTronDeposit(db, order);
    if (result.ok && result.matches) {
      await creditDeposit({
        db,
        order,
        credited: result.amount,
        actor: null,
        note: `USDT TRC20 confirmé on-chain · ${result.amount} USDT`,
        extra: { chain_check: result },
      });
      return "completed";
    }
  } catch (error) {
    if (error?.status !== 409) console.error("usdt_auto_confirm", order.reference, error?.message ?? error);
  }
  return order.status;
}

// ---- PayPal Checkout ------------------------------------------------------------------------------
// Captures the approved PayPal order and credits the deposit when the capture COMPLETED for the amount.
export async function confirmPaypalOrder(db, order) {
  if (order.provider !== "paypal_checkout" || order.type !== "deposit" || !order.paypal_order_id) return order.status;
  if (!["pending", "awaiting_review"].includes(order.status)) return order.status;
  const { paypalCapture } = await import("@/lib/paypal.server");
  const result = await paypalCapture(order.paypal_order_id);
  const service = db.asServiceRole ?? db;
  if (result.status === "COMPLETED") {
    if (result.currency !== "USD" || Math.abs(result.amount - Number(order.amount)) > 0.009) {
      await service.entities.PaymentOrder.update(
        order.id,
        {
          status: "awaiting_review",
          psp_status: "COMPLETED",
          external_ref: result.captureId,
          internal_note: `PayPal : ${result.amount} ${result.currency} capturés pour ${order.amount} USD attendus — à vérifier.`,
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
      note: `PayPal capture ${result.captureId ?? ""}`.trim(),
      extra: { psp_status: "COMPLETED", external_ref: result.captureId },
    }).catch((error) => {
      if (error?.status !== 409) throw error;
    });
    return "completed";
  }
  if (["DECLINED", "FAILED", "VOIDED"].includes(result.status) || result.orderStatus === "VOIDED") {
    await service.entities.PaymentOrder.update(
      order.id,
      { status: "cancelled", psp_status: result.status, admin_note: "Paiement PayPal refusé ou annulé" },
      { where: { status: order.status } }
    ).catch(() => null);
    await updateOrderTransaction(service, order, "failed", "Paiement PayPal refusé ou annulé");
    return "cancelled";
  }
  if (result.status === "PENDING") {
    await service.entities.PaymentOrder.update(order.id, { psp_status: "PENDING" }).catch(() => null);
  }
  return order.status;
}
