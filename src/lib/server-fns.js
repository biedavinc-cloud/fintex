import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { loadActiveAccount } from "@/lib/clients.server";
import { placeMarketOrder, settlePosition } from "@/lib/trading.server";

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);

export const getTradingState = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const db = context.getDb();
    const userId = context.user.id;
    const account = await loadActiveAccount(db, userId);
    const [openRows, closedRows, pendingRows, transactionRows] = await Promise.all([
      db.entities.Position.filter({ created_by_id: userId, status: "open" }, { sort: "-created_date", limit: 100 }),
      db.entities.Position.filter({ created_by_id: userId, status: "closed" }, { sort: "-updated_date", limit: 200 }),
      db.entities.PendingOrder.filter({ created_by_id: userId, status: "pending" }, { sort: "-created_date", limit: 50 }),
      db.entities.Transaction.filter({ created_by_id: userId }, { sort: "-created_date", limit: 100 }),
    ]);
    return {
      account,
      open: asList(openRows),
      closed: asList(closedRows),
      pending: asList(pendingRows),
      transactions: asList(transactionRows),
    };
  });

// `price` is accepted for compatibility with older clients but ignored: the server fills at its own quote.
export const openPosition = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      symbol: z.string().min(1).max(20),
      side: z.enum(["buy", "sell"]),
      lots: z.number().min(0.01).max(50),
      price: z.number().positive().optional(),
      expected_price: z.number().positive().optional(),
      deviation: z.number().min(0).max(100000).optional(),
      stop_loss: z.number().positive().nullable().optional(),
      take_profit: z.number().positive().nullable().optional(),
    })
  )
  .handler(async ({ data, context }) => {
    const { price: _ignored, ...order } = data;
    return placeMarketOrder(context.getDb(), context.user, order);
  });

export const closePosition = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      positionId: z.string().min(1).max(64),
      price: z.number().positive().optional(),
      reason: z.enum(["manual", "stop_loss", "take_profit"]).optional(),
    })
  )
  .handler(async ({ data, context }) => {
    const db = context.getDb();
    // Read as the visitor: the ownership rule refuses another client's position.
    const position = await db.entities.Position.get(data.positionId);
    if (position.created_by_id !== context.user.id) throw new Error("Position introuvable");
    if (position.status !== "open") throw new Error("Cette position est déjà clôturée");

    const reason = data.reason ?? "manual";
    const result = await settlePosition(db.asServiceRole, position, {
      reason,
      notify: context.user.notify_on_close
        ? ({ pnl }) => ({
            title: reason === "manual" ? "Position clôturée" : reason === "stop_loss" ? "Stop-loss déclenché" : "Take-profit atteint",
            message: `${position.symbol} · résultat ${pnl >= 0 ? "+" : "−"}$${Math.abs(pnl).toFixed(2)}.`,
            category: "trade",
            severity: pnl >= 0 ? "success" : "warning",
            link: "/historique-positions",
          })
        : null,
    });
    return { pnl: result.pnl, balance: result.balance, price: result.price };
  });

export const updatePositionRisk = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      positionId: z.string().min(1).max(64),
      stop_loss: z.number().positive().nullable().optional(),
      take_profit: z.number().positive().nullable().optional(),
    })
  )
  .handler(async ({ data, context }) => {
    const db = context.getDb();
    const position = await db.entities.Position.get(data.positionId);
    if (position.created_by_id !== context.user.id) throw new Error("Position introuvable");
    if (position.status !== "open") throw new Error("Impossible de modifier une position clôturée");
    const patch = {};
    if (data.stop_loss !== undefined) patch.stop_loss = data.stop_loss;
    if (data.take_profit !== undefined) patch.take_profit = data.take_profit;
    // Positions are written by the server only: clients cannot touch entry price, P&L or status.
    return db.asServiceRole.entities.Position.update(position.id, patch, { where: { status: "open" } });
  });

// Deposits and withdrawals go through PaymentOrder (see src/lib/payments-fns.js)
// so every movement is validated by the desk before funds are credited.
