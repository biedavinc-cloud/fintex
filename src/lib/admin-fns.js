import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { loadAccount, round2 } from "@/lib/clients.server";
import { dispatchCrmEvent, getPlatformSettings } from "@/lib/crm.server";
import { notifyUser } from "@/lib/notify.server";
import { getInstrument, requiredMargin } from "@/lib/instruments";
import { bonusLabel, computeBonus } from "@/lib/bonus";
import { requiredLotsForBonus } from "@/lib/wagering";
import { settlePosition } from "@/lib/trading.server";
import { audit, query } from "@/lib/db.server";
import { providerLabel } from "@/lib/psp";
import { getPspCredentials } from "@/lib/vault.server";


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

const listUsers = async (service) => asList(await service.entities.User.list("-created_date", 300));
const byUser = (rows) => new Map(rows.map((row) => [row.created_by_id, row]));

export const adminOverview = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    assertAdmin(context);
    const service = context.getDb().asServiceRole;
    const [users, profiles, accounts, orders, docs, positions, tickets] = await Promise.all([
      listUsers(service),
      asList(await service.entities.ClientProfile.list("-created_date", 300)),
      asList(await service.entities.TradingAccount.list("-created_date", 300)),
      asList(await service.entities.PaymentOrder.list("-created_date", 120)),
      asList(await service.entities.KycDocument.list("-created_date", 120)),
      asList(await service.entities.Position.filter({ status: "open" }, { limit: 200 })),
      asList(await service.entities.SupportTicket.filter({ status: "open" }, { limit: 100 })),
    ]);

    const profilesByUser = byUser(profiles);
    const accountsByUser = byUser(accounts);
    const clients = users.filter((user) => user.role !== "admin");

    const kycQueue = docs
      .filter((doc) => doc.status === "pending")
      .map((doc) => ({
        ...doc,
        client_name: profilesByUser.get(doc.created_by_id)?.full_name ?? "—",
        client_email: users.find((user) => user.id === doc.created_by_id)?.email ?? "—",
      }));

    const paymentQueue = orders
      .filter((order) =>
        order.type === "deposit" ? ["pending", "awaiting_review"].includes(order.status) : ["pending", "approved"].includes(order.status)
      )
      .map((order) => ({
        ...order,
        client_name: profilesByUser.get(order.created_by_id)?.full_name ?? order.client_name ?? "—",
        client_email: users.find((user) => user.id === order.created_by_id)?.email ?? order.client_email ?? "—",
      }));

    return {
      counts: {
        clients: clients.length,
        kycPending: profiles.filter((profile) => profile.kyc_status === "pending").length,
        kycApproved: profiles.filter((profile) => profile.kyc_status === "approved").length,
        depositsAwaiting: paymentQueue.filter((order) => order.type === "deposit").length,
        withdrawalsPending: paymentQueue.filter((order) => order.type === "withdrawal").length,
        openPositions: positions.length,
        openTickets: tickets.length,
        aum: round2(accounts.reduce((sum, account) => sum + (account.balance || 0), 0)),
        fundedClients: clients.filter((client) => (accountsByUser.get(client.id)?.balance || 0) > 0).length,
      },
      kycQueue: kycQueue.slice(0, 8),
      paymentQueue: paymentQueue.slice(0, 8),
    };
  });

export const adminListClients = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(z.object({ search: z.string().max(80).optional() }).optional())
  .handler(async ({ data, context }) => {
    assertAdmin(context);
    const service = context.getDb().asServiceRole;
    const [users, profiles, accounts, orders] = await Promise.all([
      listUsers(service),
      asList(await service.entities.ClientProfile.list("-created_date", 300)),
      asList(await service.entities.TradingAccount.list("-created_date", 300)),
      asList(await service.entities.PaymentOrder.list("-created_date", 300)),
    ]);
    const profilesByUser = byUser(profiles);
    const accountsByUser = byUser(accounts);
    const search = (data?.search ?? "").toLowerCase().trim();

    return users
      .filter((user) => user.role !== "admin")
      .map((user) => {
        const profile = profilesByUser.get(user.id);
        const account = accountsByUser.get(user.id);
        const deposits = orders
          .filter((order) => order.created_by_id === user.id && order.type === "deposit" && order.status === "completed")
          .reduce((sum, order) => sum + order.amount, 0);
        return {
          id: user.id,
          email: user.email,
          full_name: profile?.full_name || user.full_name || "—",
          country: profile?.country ?? "—",
          phone: profile?.phone ?? "—",
          kyc_status: profile?.kyc_status ?? "not_started",
          account_status: profile?.account_status ?? "active",
          balance: round2(account?.balance ?? 0),
          deposit_total: round2(deposits),
          created_date: user.created_date,
          funded: deposits > 0,
          questionnaire_completed: Boolean(profile?.questionnaire_completed),
        };
      })
      .filter((row) =>
        search
          ? `${row.full_name} ${row.email} ${row.country}`.toLowerCase().includes(search)
          : true
      );
  });

export const adminGetClient = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(z.object({ userId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    assertAdmin(context);
    const service = context.getDb().asServiceRole;
    const [users, profiles, accounts, positions, transactions, docs, orders] = await Promise.all([
      listUsers(service),
      asList(await service.entities.ClientProfile.filter({ created_by_id: data.userId })),
      asList(await service.entities.TradingAccount.filter({ created_by_id: data.userId })),
      asList(await service.entities.Position.filter({ created_by_id: data.userId }, { sort: "-created_date", limit: 50 })),
      asList(await service.entities.Transaction.filter({ created_by_id: data.userId }, { sort: "-created_date", limit: 50 })),
      asList(await service.entities.KycDocument.filter({ created_by_id: data.userId }, { sort: "-created_date", limit: 20 })),
      asList(await service.entities.PaymentOrder.filter({ created_by_id: data.userId }, { sort: "-created_date", limit: 30 })),
    ]);
    return {
      user: users.find((user) => user.id === data.userId) ?? null,
      profile: profiles[0] ?? null,
      account: accounts[0] ?? null,
      positions,
      transactions,
      docs,
      orders,
    };
  });

export const adminListKyc = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    assertAdmin(context);
    const service = context.getDb().asServiceRole;
    const [users, profiles, docs] = await Promise.all([
      listUsers(service),
      asList(await service.entities.ClientProfile.list("-created_date", 300)),
      asList(await service.entities.KycDocument.list("-created_date", 200)),
    ]);
    const profilesByUser = byUser(profiles);
    return docs
      .map((doc) => ({
        ...doc,
        client_name: profilesByUser.get(doc.created_by_id)?.full_name ?? "—",
        client_country: profilesByUser.get(doc.created_by_id)?.country ?? "—",
        client_email: users.find((user) => user.id === doc.created_by_id)?.email ?? "—",
      }))
      .sort((a, b) => (a.status === "pending" ? -1 : 1) - (b.status === "pending" ? -1 : 1));
  });

export const adminReviewKyc = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      docId: z.string().min(1),
      status: z.enum(["approved", "rejected"]),
      note: z.string().max(300).optional(),
    })
  )
  .handler(async ({ data, context }) => {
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
  });

export const adminListPayments = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    assertAdmin(context);
    const service = context.getDb().asServiceRole;
    const [users, profiles, orders] = await Promise.all([
      listUsers(service),
      asList(await service.entities.ClientProfile.list("-created_date", 300)),
      asList(await service.entities.PaymentOrder.list("-created_date", 200)),
    ]);
    const profilesByUser = byUser(profiles);
    return orders.map((order) => ({
      ...order,
      client_name: profilesByUser.get(order.created_by_id)?.full_name ?? order.client_name ?? "—",
      client_email: users.find((user) => user.id === order.created_by_id)?.email ?? order.client_email ?? "—",
      kyc_status: profilesByUser.get(order.created_by_id)?.kyc_status ?? "not_started",
    }));
  });

// Deposit and withdrawal workflow (back-office, finance role).
//
//   Deposit     pending ──client declares ref──▶ awaiting_review ──credit──▶ completed
//                                                      └──────reject─────▶ rejected
//   Withdrawal  pending (funds held) ──approve──▶ approved ──mark paid (payout ref)──▶ completed
//                    └──────────────reject (funds returned)──────────────▶ rejected
//
// Above the desk's dual-approval threshold, crediting a deposit or approving a withdrawal needs a second
// staff member: the first validation is recorded, the second (by someone else) executes it.
export const adminReviewPayment = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      orderId: z.string().min(1).max(64),
      action: z.enum(["credit", "approve", "pay", "reject"]).optional(),
      // Legacy shape (status completed / rejected) still accepted.
      status: z.enum(["completed", "rejected"]).optional(),
      note: z.string().max(300).optional(),
      credited_amount: z.number().positive().max(1000000).optional(),
      payout_ref: z.string().trim().min(3).max(160).optional(),
    })
  )
  .handler(async ({ data, context }) => {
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

      await service.entities.PaymentOrder.update(
        order.id,
        {
          status: "completed",
          credited_amount: credited,
          internal_note: data.note ?? "",
          reviewed_by: me,
          reviewed_at: now,
        },
        { where: { status: order.status } }
      );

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

      await updateOrderTransaction(service, order, "completed", "Dépôt validé par le desk", credited);
      await audit(context.user, "payment.completed", order.id, { type: "deposit", amount: credited, declared: order.amount, client: owner });
      await dispatchCrmEvent(db, "deposit.completed", {
        client: { email: profiles[0]?.email ?? order.client_email, name: profiles[0]?.full_name ?? order.client_name },
        payment: { reference: order.reference, amount: credited, provider: order.provider },
      });
      await notifyUser(db, owner, {
        title: "Dépôt crédité",
        message:
          credited === round2(order.amount)
            ? `Votre dépôt de $${formatUsd(credited)} a été crédité sur votre compte.`
            : `Votre dépôt ${order.reference} a été crédité de $${formatUsd(credited)} (montant reçu, annoncé : $${formatUsd(order.amount)}).`,
        category: "payment",
        severity: "success",
        link: "/historique-financier",
      });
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
      client: { email: profiles[0]?.email ?? order.client_email, name: profiles[0]?.full_name ?? order.client_name },
      payment: { reference: order.reference, amount: order.amount, provider: order.provider },
    });
    await notifyUser(db, owner, {
      title: "Retrait exécuté",
      message: `Votre retrait de $${formatUsd(order.amount)} a été envoyé (réf. ${data.payout_ref}).`,
      category: "payment",
      severity: "success",
      link: "/historique-financier",
    });
    return { ok: true, status: "completed" };
  });

const formatUsd = (value) => Number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

async function updateOrderTransaction(service, order, status, note, amount) {
  const rows = asList(await service.entities.Transaction.filter({ reference: order.reference, created_by_id: order.created_by_id }));
  if (rows[0]) {
    await service.entities.Transaction.update(rows[0].id, {
      status,
      note,
      ...(amount !== undefined ? { amount } : {}),
    });
  }
}

// Everything the reviewer needs next to one order: the client's file, balances, history and automatic checks.
export const adminPaymentContext = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(z.object({ orderId: z.string().min(1).max(64) }))
  .handler(async ({ data, context }) => {
    assertAdmin(context, FINANCE);
    const service = context.getDb().asServiceRole;
    const order = await service.entities.PaymentOrder.get(data.orderId);
    const owner = order.created_by_id;
    const [user, profiles, account, orders, open] = await Promise.all([
      service.entities.User.get(owner).catch(() => null),
      service.entities.ClientProfile.filter({ created_by_id: owner }, { limit: 1 }),
      loadAccount(service, owner),
      service.entities.PaymentOrder.filter({ created_by_id: owner }, { sort: "-created_date", limit: 100 }),
      service.entities.Position.filter({ created_by_id: owner, status: "open" }, { limit: 200 }),
    ]);
    const profile = asList(profiles)[0] ?? null;
    const history = asList(orders);
    const sum = (type) =>
      round2(
        history
          .filter((row) => row.type === type && row.status === "completed")
          .reduce((total, row) => total + Number(row.credited_amount ?? row.amount), 0)
      );
    const usedMargin = round2(asList(open).reduce((total, p) => total + requiredMargin(p.symbol, p.lots, p.entry_price), 0));
    const deposits = sum("deposit");
    const withdrawals = sum("withdrawal");
    const duplicateRef = order.external_ref
      ? asList(await service.entities.PaymentOrder.filter({ external_ref: order.external_ref }, { limit: 5 })).some(
          (row) => row.id !== order.id && ["awaiting_review", "completed"].includes(row.status)
        )
      : false;
    const settings = await getPlatformSettings(context.getDb());
    const depositMethods = [...new Set(history.filter((row) => row.type === "deposit" && row.status === "completed").map((row) => row.provider))];

    const checks = [
      { key: "kyc", ok: profile?.kyc_status === "approved", label: "KYC validé" },
      { key: "active", ok: !profile?.account_status || profile.account_status === "active", label: "Compte actif" },
    ];
    if (order.type === "deposit") {
      checks.push({ key: "ref", ok: Boolean(order.external_ref), label: "Référence de paiement déclarée" });
      checks.push({ key: "unique", ok: !duplicateRef, label: "Référence jamais utilisée ailleurs" });
    } else {
      checks.push({ key: "funds", ok: order.amount <= deposits + 0.01 || deposits === 0, label: "Retrait ≤ total déposé" });
      checks.push({
        key: "method",
        ok: !depositMethods.length || depositMethods.includes(order.provider),
        label: "Même moyen que les dépôts",
      });
      checks.push({ key: "margin", ok: usedMargin === 0, label: "Aucune marge mobilisée" });
    }
    return {
      order,
      client: {
        id: owner,
        email: user?.email ?? order.client_email ?? "—",
        name: profile?.full_name ?? user?.full_name ?? order.client_name ?? "—",
        country: profile?.country ?? "",
        kyc_status: profile?.kyc_status ?? "not_started",
        account_status: profile?.account_status ?? "active",
        created_date: user?.created_date ?? null,
      },
      account: {
        balance: Number(account.balance ?? 0),
        bonus_balance: Number(account.bonus_balance ?? 0),
        account_type: account.account_type ?? "real",
        used_margin: usedMargin,
        open_positions: asList(open).length,
      },
      totals: { deposits, withdrawals, net: round2(deposits - withdrawals) },
      history: history.slice(0, 12).map((row) => ({
        id: row.id,
        type: row.type,
        amount: Number(row.credited_amount ?? row.amount),
        status: row.status,
        provider: row.provider,
        reference: row.reference,
        created_date: row.created_date,
      })),
      checks,
      dual_approval_threshold: Number(settings?.dual_approval_threshold ?? 0),
      settings: { usdt_address: settings?.usdt_address ?? "" },
    };
  });

// On-chain check of a USDT (TRC20) deposit: finds the declared transaction among the transfers received by
// the desk's address (TronGrid, with the vault key when configured) and compares amount and recipient.
export const adminVerifyDeposit = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ orderId: z.string().min(1).max(64) }))
  .handler(async ({ data, context }) => {
    assertAdmin(context, FINANCE);
    const service = context.getDb().asServiceRole;
    const order = await service.entities.PaymentOrder.get(data.orderId);
    if (order.type !== "deposit" || !["usdt_trc20", "izichange_usdt"].includes(order.provider)) {
      return { ok: false, message: "Vérification automatique disponible pour les dépôts USDT (TRC20) uniquement." };
    }
    const hash = String(order.external_ref ?? "").trim().replace(/^0x/i, "");
    if (!/^[0-9a-fA-F]{64}$/.test(hash)) return { ok: false, message: "La référence déclarée n'est pas un hash de transaction TRON (64 caractères hexadécimaux)." };
    const settings = await getPlatformSettings(context.getDb());
    const address = settings?.usdt_address;
    if (!address) return { ok: false, message: "Renseignez l'adresse de dépôt USDT dans Paramètres." };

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
    const result = {
      ok: true,
      amount,
      from: tx.from,
      to: tx.to,
      at: new Date(Number(tx.block_timestamp)).toISOString(),
      matches: Math.abs(amount - Number(order.amount)) < 0.01,
    };
    await service.entities.PaymentOrder.update(order.id, { chain_check: result });
    await audit(context.user, "payment.chain_check", order.id, { amount, matches: result.matches });
    return {
      ...result,
      message: result.matches
        ? `Transaction confirmée : ${amount} USDT reçus le ${new Date(result.at).toUTCString()}.`
        : `Transaction confirmée mais montant différent : ${amount} USDT reçus pour $${formatUsd(order.amount)} annoncés.`,
    };
  });

const USDT_TRC20 = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";

export const adminAdjustBalance = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({ userId: z.string().min(1).max(64), amount: z.number().min(-100000).max(100000), note: z.string().max(200).optional() })
  )
  .handler(async ({ data, context }) => {
    assertAdmin(context, FINANCE);
    const service = context.getDb().asServiceRole;
    const account = await loadAccount(service, data.userId);
    const updated = await service.entities.TradingAccount.increment(account.id, "balance", round2(data.amount), { min: 0 });
    if (data.amount !== 0) {
      await service.entities.Transaction.create({
        created_by_id: data.userId,
        type: "adjustment",
        amount: round2(data.amount),
        currency: "USD",
        method: "Ajustement desk",
        status: "completed",
        reference: `ADM-${Date.now().toString(36).toUpperCase()}`,
        note: data.note || (data.amount > 0 ? "Crédit administrateur" : "Débit administrateur"),
      });
    }
    await audit(context.user, "account.adjust", account.id, { client: data.userId, amount: data.amount, note: data.note ?? "" });
    return { balance: updated.balance };
  });

export const adminCreditAccount = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      userId: z.string().min(1).max(64),
      amount: z.number().min(-1000000).max(1000000),
      account_type: z.enum(["real", "demo"]).optional(),
      note: z.string().max(200).optional(),
    })
  )
  .handler(async ({ data, context }) => {
    assertAdmin(context, FINANCE);
    const db = context.getDb();
    const service = db.asServiceRole;
    const account = await loadAccount(service, data.userId);
    const patch = data.account_type ? { account_type: data.account_type } : {};
    const updated = await service.entities.TradingAccount.increment(account.id, "balance", round2(data.amount), { min: 0, patch });

    if (data.amount !== 0) {
      await service.entities.Transaction.create({
        created_by_id: data.userId,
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
  });

export const adminGetSettings = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    assertAdmin(context);
    return getPlatformSettings(context.getDb());
  });

export const adminSaveSettings = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      usdt_address: z.string().max(200).optional(),
      usdt_network: z.string().max(30).optional(),
      payunit_merchant: z.string().max(120).optional(),
      paypal_email: z.string().max(120).optional(),
      paypal_checkout_link: z
        .string()
        .max(400)
        .refine((value) => !value || /^https:\/\//.test(value), "Le lien PayPal doit commencer par https://")
        .optional(),
      bank_beneficiary: z.string().max(160).optional(),
      bank_name: z.string().max(160).optional(),
      bank_iban: z.string().max(60).optional(),
      bank_account_number: z.string().max(60).optional(),
      bank_swift: z.string().max(20).optional(),
      disabled_providers: z.array(z.enum(["paypal_checkout", "izichange_usdt", "usdt_trc20", "payunit", "paypal", "bank_transfer"])).max(10).optional(),
      support_email: z.string().max(120).optional(),
      deposit_note: z.string().max(400).optional(),
      withdrawal_note: z.string().max(400).optional(),
      min_deposit: z.number().min(1).max(100000).optional(),
      min_withdrawal: z.number().min(1).max(100000).optional(),
      dual_approval_threshold: z.number().min(0).max(10000000).optional(),
      welcome_bonus_enabled: z.boolean().optional(),
      welcome_bonus_percent: z.number().min(0).max(100).optional(),
      bonus_type: z.enum(["percent", "fixed"]).optional(),
      bonus_fixed: z.number().min(0).max(100000).optional(),
      bonus_rule: z.enum(["first_deposit", "every_deposit"]).optional(),
      bonus_min_deposit: z.number().min(0).max(100000).optional(),
      bonus_max: z.number().min(0).max(100000).optional(),
      bonus_wagering_multiplier: z.number().min(0).max(50).optional(),
      bonus_min_volume: z.number().min(0).max(10000).optional(),
      crm_enabled: z.boolean().optional(),
      crm_provider: z.enum(["zapier", "make", "hubspot", "generic"]).optional(),
      crm_webhook_url: z
        .string()
        .max(400)
        .refine((value) => !value || /^https:\/\//.test(value), "L'URL du webhook doit commencer par https://")
        .optional(),
      crm_events: z.string().max(400).optional(),
    })
  )
  .handler(async ({ data, context }) => {
    assertAdmin(context, DESK);
    const service = context.getDb().asServiceRole;
    const existing = await getPlatformSettings(context.getDb());
    await audit(context.user, "settings.update", existing?.id ?? null, { keys: Object.keys(data) });
    if (existing) return service.entities.PlatformSetting.update(existing.id, data);
    return service.entities.PlatformSetting.create(data);
  });

export const adminTestCrm = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    assertAdmin(context, DESK);
    const db = context.getDb();
    const settings = await getPlatformSettings(db);
    if (!settings?.crm_webhook_url) throw new Error("Renseignez d'abord une URL de webhook.");
    const response = await fetch(settings.crm_webhook_url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source: "fintex-capital",
        event: "crm.test",
        occurred_at: new Date().toISOString(),
        client: { email: "test@fintexcapital.ae", name: "Test CRM", country: "Émirats arabes unis" },
      }),
    });
    await db.asServiceRole.entities.PlatformSetting.update(settings.id, {
      crm_last_at: new Date().toISOString(),
      crm_last_status: response.ok ? `OK ${response.status}` : `Erreur ${response.status}`,
    });
    return { ok: response.ok, status: response.status };
  });

export const adminListPositions = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(z.object({ scope: z.enum(["open", "pending", "closed"]).optional() }).optional())
  .handler(async ({ data, context }) => {
    assertAdmin(context);
    const service = context.getDb().asServiceRole;
    const scope = data?.scope ?? "open";
    const [rows, users, profiles] = await Promise.all([
      scope === "pending"
        ? service.entities.PendingOrder.filter({ status: "pending" }, { sort: "-created_date", limit: 200 })
        : service.entities.Position.filter({ status: scope }, { sort: "-created_date", limit: 200 }),
      listUsers(service),
      asList(await service.entities.ClientProfile.list("-created_date", 300)),
    ]);
    const profilesByUser = byUser(profiles);
    return asList(rows).map((row) => {
      const instrument = getInstrument(row.symbol);
      return {
        ...row,
        digits: instrument?.digits ?? 2,
        client_name: profilesByUser.get(row.created_by_id)?.full_name ?? "—",
        client_email: users.find((user) => user.id === row.created_by_id)?.email ?? "—",
        kyc_status: profilesByUser.get(row.created_by_id)?.kyc_status ?? "not_started",
      };
    });
  });

export const adminCancelPendingOrder = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ orderId: z.string().min(1), note: z.string().max(200).optional() }))
  .handler(async ({ data, context }) => {
    assertAdmin(context, DESK);
    const db = context.getDb();
    const service = db.asServiceRole;
    const order = await service.entities.PendingOrder.get(data.orderId);
    if (order.status !== "pending") throw new Error("Cet ordre n'est plus en attente.");
    await service.entities.PendingOrder.update(
      order.id,
      { status: "cancelled", note: data.note ?? "Annulé par le desk" },
      { where: { status: "pending" } }
    );
    await notifyUser(db, order.created_by_id, {
      title: "Ordre en attente annulé",
      message: `Votre ordre ${order.order_type === "limit" ? "limite" : "stop"} sur ${order.symbol} a été annulé par le desk.`,
      category: "trade",
      severity: "warning",
      link: "/historique-positions",
    });
    return { ok: true };
  });

export const adminUpdatePosition = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      positionId: z.string().min(1),
      entry_price: z.number().positive().optional(),
      lots: z.number().min(0.01).max(50).optional(),
      stop_loss: z.number().positive().nullable().optional(),
      take_profit: z.number().positive().nullable().optional(),
      adjustment: z.number().min(-100000).max(100000).optional(),
      note: z.string().max(200).optional(),
    })
  )
  .handler(async ({ data, context }) => {
    assertAdmin(context, DESK);
    const db = context.getDb();
    const service = db.asServiceRole;
    const position = await service.entities.Position.get(data.positionId);
    if (position.status !== "open") throw new Error("Cette position est déjà clôturée.");

    const patch = {};
    if (data.entry_price !== undefined) patch.entry_price = data.entry_price;
    if (data.lots !== undefined) patch.lots = data.lots;
    if (data.stop_loss !== undefined) patch.stop_loss = data.stop_loss;
    if (data.take_profit !== undefined) patch.take_profit = data.take_profit;

    if (Object.keys(patch).length) {
      await service.entities.Position.update(position.id, patch, { where: { status: "open" } });
    }

    const adjustment = round2(data.adjustment ?? 0);
    if (adjustment !== 0) {
      const account = await loadAccount(service, position.created_by_id);
      await service.entities.TradingAccount.increment(account.id, "balance", adjustment, { min: 0 });
      await service.entities.Transaction.create({
        created_by_id: position.created_by_id,
        type: "adjustment",
        amount: adjustment,
        currency: "USD",
        method: position.symbol,
        status: "completed",
        reference: `ADJ-${position.id.slice(0, 6).toUpperCase()}`,
        note: data.note || "Ajustement desk sur position",
      });
    }
    await audit(context.user, "position.update", position.id, { patch, adjustment, client: position.created_by_id });

    await notifyUser(db, position.created_by_id, {
      title: "Position ajustée par le desk",
      message: `${position.symbol} · ${data.note || "Les paramètres de votre position ont été mis à jour."}${
        adjustment !== 0 ? ` Ajustement : ${adjustment > 0 ? "+" : "−"}$${Math.abs(adjustment)}.` : ""
      }`,
      category: "trade",
      severity: "info",
      link: "/details-position?id=" + position.id,
    });

    return { ok: true, adjustment };
  });

export const adminClosePosition = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({ positionId: z.string().min(1).max(64), price: z.number().positive().optional(), note: z.string().max(200).optional() })
  )
  .handler(async ({ data, context }) => {
    assertAdmin(context, DESK);
    const db = context.getDb();
    const service = db.asServiceRole;
    const position = await service.entities.Position.get(data.positionId);
    if (position.status !== "open") throw new Error("Cette position est déjà clôturée.");

    const result = await settlePosition(service, position, {
      reason: "admin",
      price: data.price,
      notify: ({ pnl, price }) => ({
        title: "Position clôturée par le desk",
        message: `${position.symbol} · ${position.side === "buy" ? "achat" : "vente"} ${position.lots} lot(s) clôturé à ${price}. Résultat : ${
          pnl >= 0 ? "+" : "−"
        }$${Math.abs(pnl).toLocaleString("en-US", { minimumFractionDigits: 2 })}.${data.note ? ` ${data.note}` : ""}`,
        category: "trade",
        severity: pnl >= 0 ? "info" : "warning",
        link: "/historique-positions",
      }),
    });
    await audit(context.user, "position.close", position.id, { price: result.price, pnl: result.pnl, client: position.created_by_id });
    return { pnl: result.pnl };
  });

export const adminUpdatePositionRisk = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      positionId: z.string().min(1),
      stop_loss: z.number().positive().nullable().optional(),
      take_profit: z.number().positive().nullable().optional(),
    })
  )
  .handler(async ({ data, context }) => {
    assertAdmin(context, DESK);
    const service = context.getDb().asServiceRole;
    const position = await service.entities.Position.get(data.positionId);
    if (position.status !== "open") throw new Error("Position déjà clôturée.");
    const patch = {};
    if (data.stop_loss !== undefined) patch.stop_loss = data.stop_loss;
    if (data.take_profit !== undefined) patch.take_profit = data.take_profit;
    await service.entities.Position.update(position.id, patch, { where: { status: "open" } });
    await notifyUser(context.getDb(), position.created_by_id, {
      title: "Gestion du risque mise à jour",
      message: `Le desk a modifié les protections de votre position ${position.symbol}.`,
      category: "trade",
      severity: "info",
      link: "/details-position?id=" + position.id,
    });
    return { ok: true };
  });

export const adminBroadcastNotification = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      title: z.string().min(3).max(120),
      message: z.string().min(3).max(600),
      severity: z.enum(["info", "success", "warning", "critical"]).optional(),
    })
  )
  .handler(async ({ data, context }) => {
    assertAdmin(context, DESK);
    // One statement for the whole client base instead of one request per client.
    const rows = await query(
      `insert into records (entity, created_by_id, data)
       select 'Notification', null, jsonb_build_object('user_id', u.id, 'title', $1::text, 'message', $2::text,
              'category', 'system', 'severity', $3::text, 'link', '/centre-notifications', 'read', false)
         from app_users u where u.role = 'user' and u.disabled = false
       returning id`,
      [data.title, data.message, data.severity ?? "info"]
    );
    await audit(context.user, "notification.broadcast", null, { title: data.title, sent: rows.length });
    return { sent: rows.length };
  });

export const adminReplySupportTicket = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      ticketId: z.string().min(1),
      reply: z.string().min(2).max(2000),
      status: z.enum(["open", "answered", "closed"]).optional(),
    })
  )
  .handler(async ({ data, context }) => {
    assertAdmin(context, SUPPORT);
    const db = context.getDb();
    const service = db.asServiceRole;
    const ticket = await service.entities.SupportTicket.get(data.ticketId);
    await service.entities.SupportTicket.update(ticket.id, {
      reply: data.reply,
      status: data.status ?? "answered",
    });
    await notifyUser(db, ticket.created_by_id, {
      title: data.status === "closed" ? "Ticket résolu" : "Réponse du support",
      message: `${ticket.subject} — ${data.reply.slice(0, 200)}`,
      category: "system",
      severity: "info",
      link: "/support-client",
    });
    return { ok: true };
  });