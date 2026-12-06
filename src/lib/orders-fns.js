import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { getInstrument } from "@/lib/instruments";
import { getProfile, isFunded } from "@/lib/clients.server";
import { placeMarketOrder } from "@/lib/trading.server";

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
    const base44 = context.getBase44();

    const profile = await getProfile(base44, context.user.id);
    if (!profile || !profile.questionnaire_completed) {
      throw new Error("Complétez le questionnaire d'adéquation avant votre premier ordre.");
    }
    if (!(await isFunded(base44, context.user.id))) {
      throw new Error("Effectuez un dépôt pour activer votre compte.");
    }

    return base44.entities.PendingOrder.create({
      symbol: instrument.symbol,
      name: instrument.name,
      side: data.side,
      order_type: data.order_type,
      lots: data.lots,
      trigger_price: data.trigger_price,
      stop_loss: data.stop_loss ?? undefined,
      take_profit: data.take_profit ?? undefined,
      status: "pending",
      account_tier: profile?.account_tier,
    });
  });

export const cancelPendingOrder = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ orderId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const order = await base44.entities.PendingOrder.get(data.orderId);
    if (order.status !== "pending") throw new Error("Cet ordre n'est plus en attente.");
    return base44.entities.PendingOrder.update(order.id, { status: "cancelled" });
  });

export const triggerPendingOrder = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ orderId: z.string().min(1), price: z.number().positive() }))
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const order = await base44.entities.PendingOrder.get(data.orderId);
    if (order.status !== "pending") return { skipped: true };

    const position = await placeMarketOrder(base44, context.user, {
      symbol: order.symbol,
      side: order.side,
      lots: order.lots,
      price: data.price,
      stop_loss: order.stop_loss ?? undefined,
      take_profit: order.take_profit ?? undefined,
    });

    await base44.entities.PendingOrder.update(order.id, {
      status: "triggered",
      triggered_at: new Date().toISOString(),
      position_id: position.id,
    });

    return { position };
  });

export const listPendingOrders = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) =>
    asList(
      await context
        .getBase44()
        .entities.PendingOrder.filter(
          { created_by_id: context.user.id, status: "pending" },
          { sort: "-created_date", limit: 50 }
        )
    )
  );