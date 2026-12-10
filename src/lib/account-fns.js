import { clientOrderView } from "@/lib/orders";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { computeNextStep, getDepositState, getProfile, loadAccount, round2 } from "@/lib/clients.server";

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);

export const getAccountOverview = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const db = context.getDb();
    const userId = context.user.id;
    const account = await loadAccount(db, userId);
    const profile = await getProfile(db, userId, { create: true });

    const [openRows, closedRows, notificationRows, orderRows, depositState] = await Promise.all([
      db.entities.Position.filter({ created_by_id: userId, status: "open" }, { sort: "-created_date", limit: 50 }),
      db.entities.Position.filter({ created_by_id: userId, status: "closed" }, { sort: "-updated_date", limit: 200 }),
      db.entities.Notification.filter({ user_id: userId }, { sort: "-created_date", limit: 40 }),
      db.entities.PaymentOrder.filter({ created_by_id: userId }, { sort: "-created_date", limit: 40 }),
      getDepositState(db, userId),
    ]);

    const open = asList(openRows);
    const closed = asList(closedRows);
    const notifications = asList(notificationRows);
    const orders = asList(orderRows);
    const wins = closed.filter((position) => (position.pnl ?? 0) > 0);
    const funded = depositState.completed > 0 || depositState.open || Number(account?.balance ?? 0) > 0;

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
        .getDb()
        .entities.Position.filter({ created_by_id: context.user.id, status: "closed" }, { sort: "-updated_date", limit: 300 })
    );
    return rows;
  });

export const getFinancialHistory = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const db = context.getDb();
    const userId = context.user.id;
    const [orderRows, transactionRows] = await Promise.all([
      db.entities.PaymentOrder.filter({ created_by_id: userId }, { sort: "-created_date", limit: 100 }),
      db.entities.Transaction.filter({ created_by_id: userId }, { sort: "-created_date", limit: 100 }),
    ]);
    return { orders: asList(orderRows).map(clientOrderView), transactions: asList(transactionRows) };
  });

export const listNotifications = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) =>
    asList(
      await context
        .getDb()
        .entities.Notification.filter({ user_id: context.user.id }, { sort: "-created_date", limit: 100 })
    )
  );

export const markNotificationRead = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const db = context.getDb();
    const notification = await db.entities.Notification.get(data.id).catch(() => null);
    if (!notification || notification.user_id !== context.user.id) throw new Error("Notification introuvable");
    return db.entities.Notification.update(notification.id, { read: true });
  });

export const markAllNotificationsRead = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const db = context.getDb();
    const rows = asList(
      await db.entities.Notification.filter({ user_id: context.user.id, read: false }, { limit: 100 })
    );
    for (const row of rows) await db.entities.Notification.update(row.id, { read: true });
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
      preferred_asset: z.enum(["Forex", "Indices", "Metals", "Energies", "Crypto", "Stocks"]).optional(),
      trading_experience: z.enum(["Débutant", "Intermédiaire", "Avancé", "Professionnel"]).optional(),
      notify_on_open: z.boolean().optional(),
      notify_on_close: z.boolean().optional(),
      notify_email: z.boolean().optional(),
      confirm_orders: z.boolean().optional(),
    })
  )
  .handler(async ({ data, context }) => {
    const user = await context.getDb().asServiceRole.entities.User.update(context.user.id, data);
    const { password_hash: _ignored, ...rest } = user;
    return rest;
  });