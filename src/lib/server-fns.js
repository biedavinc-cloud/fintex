import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { positionPnl } from "@/lib/instruments";
import { loadAccount, round2 } from "@/lib/clients.server";
import { notifyUser } from "@/lib/notify.server";
import { placeMarketOrder } from "@/lib/trading.server";
import { registerTradedVolume } from "@/lib/wagering.server";

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);

export const getTradingState = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const base44 = context.getBase44();
    const userId = context.user.id;
    const account = await loadAccount(base44, userId);
    const [openRows, closedRows, pendingRows, transactionRows] = await Promise.all([
      base44.entities.Position.filter({ created_by_id: userId, status: "open" }, { sort: "-created_date", limit: 100 }),
      base44.entities.Position.filter({ created_by_id: userId, status: "closed" }, { sort: "-updated_date", limit: 200 }),
      base44.entities.PendingOrder.filter({ created_by_id: userId, status: "pending" }, { sort: "-created_date", limit: 50 }),
      base44.entities.Transaction.filter({ created_by_id: userId }, { sort: "-created_date", limit: 100 }),
    ]);
    return {
      account,
      open: asList(openRows),
      closed: asList(closedRows),
      pending: asList(pendingRows),
      transactions: asList(transactionRows),
    };
  });

export const openPosition = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      symbol: z.string().min(1).max(20),
      side: z.enum(["buy", "sell"]),
      lots: z.number().min(0.01).max(50),
      price: z.number().positive(),
      stop_loss: z.number().positive().optional(),
      take_profit: z.number().positive().optional(),
    })
  )
  .handler(async ({ data, context }) => placeMarketOrder(context.getBase44(), context.user, data));

export const closePosition = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      positionId: z.string().min(1),
      price: z.number().positive(),
      reason: z.enum(["manual", "stop_loss", "take_profit"]).optional(),
    })
  )
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const position = await base44.entities.Position.get(data.positionId);
    if (position.status !== "open") throw new Error("Cette position est déjà clôturée");

    const pnl = round2(positionPnl(position, data.price));
    await base44.entities.Position.update(position.id, {
      status: "closed",
      close_price: data.price,
      pnl,
      close_reason: data.reason ?? "manual",
      closed_at: new Date().toISOString(),
    });

    const service = base44.asServiceRole;
    const account = await loadAccount(service, context.user.id);
    const balance = round2(account.balance + pnl);
    await service.entities.TradingAccount.update(account.id, { balance });
    await registerTradedVolume(service, context.user.id, position.lots);

    await base44.entities.Transaction.create({
      type: "trade",
      amount: pnl,
      currency: "USD",
      method: position.symbol,
      status: "completed",
      reference: `TRD-${position.id.slice(0, 6).toUpperCase()}`,
      note: `${position.side === "buy" ? "Achat" : "Vente"} ${position.lots} lot(s) ${position.symbol} clôturé`,
    });

    if (context.user.notify_on_close ?? context.user.data?.notify_on_close) {
      await notifyUser(base44, context.user.id, {
        title: "Position clôturée",
        message: `${position.symbol} · résultat ${pnl >= 0 ? "+" : "−"}$${Math.abs(pnl)}.`,
        category: "trade",
        severity: pnl >= 0 ? "success" : "warning",
        link: "/historique-positions",
      });
    }

    return { pnl, balance };
  });

export const updatePositionRisk = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      positionId: z.string().min(1),
      stop_loss: z.number().positive().nullable().optional(),
      take_profit: z.number().positive().nullable().optional(),
    })
  )
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const position = await base44.entities.Position.get(data.positionId);
    if (position.status !== "open") throw new Error("Impossible de modifier une position clôturée");
    const patch = {};
    if (data.stop_loss !== undefined) patch.stop_loss = data.stop_loss;
    if (data.take_profit !== undefined) patch.take_profit = data.take_profit;
    return base44.entities.Position.update(position.id, patch);
  });

// Deposits and withdrawals go through PaymentOrder (see src/lib/payments-fns.js)
// so every movement is validated by the desk before funds are credited.