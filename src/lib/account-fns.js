import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { computeNextStep, getDepositState, getProfile, loadAccount, round2 } from "@/lib/clients.server";

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);

export const getAccountOverview = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const base44 = context.getBase44();
    const userId = context.user.id;
    const account = await loadAccount(base44, userId);
    const profile = await getProfile(base44, userId, { create: true });

    const [openRows, closedRows, notificationRows, orderRows, depositState] = await Promise.all([
      base44.entities.Position.filter({ created_by_id: userId, status: "open" }, { sort: "-created_date", limit: 50 }),
      base44.entities.Position.filter({ created_by_id: userId, status: "closed" }, { sort: "-updated_date", limit: 200 }),
      base44.entities.Notification.filter({ user_id: userId }, { sort: "-created_date", limit: 40 }),
      base44.entities.PaymentOrder.filter({ created_by_id: userId }, { sort: "-created_date", limit: 40 }),
      getDepositState(base44, userId),
    ]);

    const open = asList(openRows);
    const closed = asList(closedRows);
    const notifications = asList(notificationRows);
    const orders = asList(orderRows);
    const wins = closed.filter((position) => (position.pnl ?? 0) > 0);
    const funded = depositState.completed >= 10 || depositState.open;

    return {
      account,
      profile,
      open,
      closed: closed.slice(0, 6),
      notifications: notifications.slice(0, 6),
      unread: notifications.filter((item) => !item.read).length,
      orders: orders.slice(0, 6),
      stats: {
        closedCount: closed.length,
        winRate: closed.length ? Math.round((wins.length / closed.length) * 100) : 0,
        realized: round2(closed.reduce((sum, position) => sum + (position.pnl ?? 0), 0)),
        deposits: depositState.completed,
        withdrawals: round2(
          orders
            .filter((order) => order.type === "withdrawal" && order.status === "completed")
            .reduce((sum, order) => sum + order.amount, 0)
        ),
      },
      nextStep: computeNextStep(profile, funded),
    };
  });

export const getClosedPositions = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const rows = asList(
      await context
        .getBase44()
        .entities.Position.filter({ created_by_id: context.user.id, status: "closed" }, { sort: "-updated_date", limit: 300 })
    );
    return rows;
  });

export const getFinancialHistory = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const base44 = context.getBase44();
    const userId = context.user.id;
    const [orderRows, transactionRows] = await Promise.all([
      base44.entities.PaymentOrder.filter({ created_by_id: userId }, { sort: "-created_date", limit: 100 }),
      base44.entities.Transaction.filter({ created_by_id: userId }, { sort: "-created_date", limit: 100 }),
    ]);
    return { orders: asList(orderRows), transactions: asList(transactionRows) };
  });

export const listNotifications = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) =>
    asList(
      await context
        .getBase44()
        .entities.Notification.filter({ user_id: context.user.id }, { sort: "-created_date", limit: 100 })
    )
  );

export const markNotificationRead = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const notification = await base44.entities.Notification.get(data.id);
    if (notification.user_id !== context.user.id) throw new Error("Notification introuvable");
    return base44.entities.Notification.update(notification.id, { read: true });
  });

export const markAllNotificationsRead = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const base44 = context.getBase44();
    const rows = asList(
      await base44.entities.Notification.filter({ user_id: context.user.id, read: false }, { limit: 100 })
    );
    await Promise.all(rows.map((row) => base44.entities.Notification.update(row.id, { read: true })));
    return { updated: rows.length };
  });

export const saveTradingSettings = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      risk_per_trade: z.number().min(0).max(100).optional(),
      max_daily_loss: z.number().min(0).max(1000000).optional(),
      default_sl_pips: z.number().min(0).max(5000).optional(),
      default_tp_pips: z.number().min(0).max(5000).optional(),
      preferred_asset: z.enum(["Forex", "Indices", "Metals", "Energies", "Crypto"]).optional(),
      trading_experience: z.enum(["Débutant", "Intermédiaire", "Avancé", "Professionnel"]).optional(),
      notify_on_open: z.boolean().optional(),
      notify_on_close: z.boolean().optional(),
      notify_email: z.boolean().optional(),
      confirm_orders: z.boolean().optional(),
    })
  )
  .handler(async ({ data, context }) => context.getBase44().auth.updateMe(data));