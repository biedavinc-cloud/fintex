import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { getInstrument } from "@/lib/instruments";
import { getProfile, isDemo, isFunded, loadActiveAccount } from "@/lib/clients.server";
import { executePendingOrder } from "@/lib/pending.server";
import { getStoredQuotes } from "@/lib/market-data.server";

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);


export const createPendingOrder = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      symbol: z.string().min(1).max(20),
      side: z.enum(["buy", "sell"]),
      order_type: z.enum(["limit", "stop"]),
      lots: z.number().min(0.01).max(50),
      trigger_price: z.number().positive(),
      stop_loss: z.number().positive().nullable().optional(),
      take_profit: z.number().positive().nullable().optional(),
    })
  )
  .handler(async ({ data, context }) => {
    const instrument = getInstrument(data.symbol);
    if (!instrument) throw new Error("Instrument inconnu");
    const db = context.getDb();

    const account = await loadActiveAccount(db, context.user.id);
    const profile = await getProfile(db, context.user.id);
    if (!isDemo(account) && (!profile || !profile.questionnaire_completed)) {
      throw new Error("Complétez le questionnaire d'adéquation avant votre premier ordre.");
    }
    if (!(await isFunded(db, context.user.id, account))) {
      throw new Error("Déposez des fonds pour commencer à trader : votre dépôt doit être crédité avant votre premier ordre.");
    }
    const stored = (await getStoredQuotes([instrument.symbol]))[instrument.symbol];
    if (!stored || stored.source === "delayed") {
      throw new Error(`${instrument.symbol} n'est disponible qu'en cotation différée pour le moment : il n'est pas négociable.`);
    }

    return db.entities.PendingOrder.create({
      account_id: account.id,
      symbol: instrument.symbol,
      name: instrument.name,
      side: data.side,
      order_type: data.order_type,
      lots: data.lots,
      trigger_price: data.trigger_price,
      stop_loss: data.stop_loss ?? undefined,
      take_profit: data.take_profit ?? undefined,
      status: "pending",
    });
  });

export const cancelPendingOrder = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ orderId: z.string().min(1).max(64) }))
  .handler(async ({ data, context }) => {
    const db = context.getDb();
    const order = await db.entities.PendingOrder.get(data.orderId);
    if (order.created_by_id !== context.user.id) throw new Error("Ordre introuvable");
    if (order.status !== "pending") throw new Error("Cet ordre n'est plus en attente.");
    return db.entities.PendingOrder.update(order.id, { status: "cancelled" }, { where: { status: "pending" } });
  });

// Executes a pending order once the server-side quote has reached its trigger. The client only signals;
// the trigger condition and the fill price are evaluated here.
export const triggerPendingOrder = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ orderId: z.string().min(1).max(64), price: z.number().positive().optional() }))
  .handler(async ({ data, context }) => executePendingOrder(context.getDb(), context.user, data.orderId));

export const listPendingOrders = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) =>
    asList(
      await context
        .getDb()
        .entities.PendingOrder.filter(
          { created_by_id: context.user.id, status: "pending" },
          { sort: "-created_date", limit: 50 }
        )
    )
  );