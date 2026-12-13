import { pendingReached } from "@/lib/market";
import { getStoredQuotes } from "@/lib/market-data.server";
import { placeMarketOrder } from "@/lib/trading.server";
import { accountForRecord } from "@/lib/clients.server";

export async function executePendingOrder(db, user, orderId) {
  const order = await db.entities.PendingOrder.get(orderId);
  if (order.created_by_id !== user.id) throw new Error("Ordre introuvable");
  if (order.status !== "pending") return { skipped: true };
  const quote = (await getStoredQuotes([order.symbol]))[order.symbol];
  if (!quote?.market_open || quote.source === "delayed" || !pendingReached(order, quote.mid)) return { skipped: true };

  // Claim the order first so a concurrent trigger cannot open a second position.
  try {
    await db.asServiceRole.entities.PendingOrder.update(
      order.id,
      { status: "triggered", triggered_at: new Date().toISOString() },
      { where: { status: "pending" } }
    );
  } catch {
    return { skipped: true };
  }

  try {
    const position = await placeMarketOrder(db, user, {
      symbol: order.symbol,
      side: order.side,
      lots: order.lots,
      stop_loss: order.stop_loss ?? undefined,
      take_profit: order.take_profit ?? undefined,
    }, await accountForRecord(db.asServiceRole, order));
    await db.asServiceRole.entities.PendingOrder.update(order.id, { position_id: position.id });
    return { position };
  } catch (error) {
    await db.asServiceRole.entities.PendingOrder.update(order.id, {
      status: "cancelled",
      note: `Non exécuté : ${error?.message ?? "erreur"}`.slice(0, 200),
    });
    return { skipped: true, error: error?.message };
  }
}
