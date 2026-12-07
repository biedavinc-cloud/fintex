// Scheduled risk engine (Cron Trigger, every minute): executes stop-loss / take-profit and pending orders
// against the desk feed even when the client's browser is closed, then purges expired sessions and codes.
import { query } from "@/lib/db.server";
import { createStore } from "@/lib/entities.server";
import { exitFromQuote, pendingReached, riskTrigger } from "@/lib/market";
import { getStoredQuotes, refreshMarketData } from "@/lib/market-data.server";
import { executePendingOrder } from "@/lib/pending.server";
import { settlePosition } from "@/lib/trading.server";
import { autoConfirmUsdt, confirmPayunitOrder, confirmPaypalOrder } from "@/lib/deposits.server";

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);

export async function runRiskSweep() {
  const service = createStore({ service: true });
  const summary = { closed: 0, triggered: 0, errors: 0 };

  await refreshMarketData();
  const quotes = await getStoredQuotes();

  const open = asList(await service.entities.Position.filter({ status: "open" }, { limit: 1000 }));
  for (const position of open) {
    if (!position.stop_loss && !position.take_profit) continue;
    const quote = quotes[position.symbol];
    if (!quote?.market_open || quote.source === "delayed") continue;
    const reason = riskTrigger(position, exitFromQuote(position, quote));
    if (!reason) continue;
    try {
      await settlePosition(service, position, {
        reason,
        notify: ({ pnl }) => ({
          title: reason === "stop_loss" ? "Stop-loss déclenché" : "Take-profit atteint",
          message: `${position.symbol} · position clôturée, résultat ${pnl >= 0 ? "+" : "−"}$${Math.abs(pnl).toFixed(2)}.`,
          category: "trade",
          severity: pnl >= 0 ? "success" : "warning",
          link: "/historique-positions",
        }),
      });
      summary.closed += 1;
    } catch (error) {
      if (error?.status !== 409) {
        // 409: already settled concurrently, or the market closed in between.
        summary.errors += 1;
        console.error("risk_sweep_close", position.id, error?.message ?? error);
      }
    }
  }

  const pending = asList(await service.entities.PendingOrder.filter({ status: "pending" }, { limit: 1000 }));
  const users = new Map();
  for (const order of pending) {
    const quote = quotes[order.symbol];
    if (!quote?.market_open || quote.source === "delayed" || !pendingReached(order, quote.mid)) continue;
    try {
      if (!users.has(order.created_by_id)) users.set(order.created_by_id, await service.entities.User.get(order.created_by_id));
      const user = users.get(order.created_by_id);
      // Run as the order's owner so the same checks as an interactive order apply.
      const result = await executePendingOrder(createStore({ user }), user, order.id);
      if (result?.position) summary.triggered += 1;
    } catch (error) {
      summary.errors += 1;
      console.error("risk_sweep_pending", order.id, error?.message ?? error);
    }
  }

  // PayUnit deposits still open (webhook missed or client never came back): re-check them for 24 h.
  const payunit = asList(await service.entities.PaymentOrder.filter({ provider: "payunit", status: "pending" }, { limit: 50 }));
  for (const order of payunit) {
    if (!order.psp_transaction_id || Date.now() - Date.parse(order.created_date) > 86_400_000) continue;
    if (Date.now() - Date.parse(order.created_date) < 60_000) continue;
    try {
      await confirmPayunitOrder(service, order);
    } catch (error) {
      console.error("payunit_sweep", order.reference, error?.message ?? error);
    }
  }

  // USDT deposits declared but not yet confirmed on-chain (just sent): re-checked every 2 minutes for 24 h.
  const usdt = asList(await service.entities.PaymentOrder.filter({ status: "awaiting_review", type: "deposit" }, { limit: 50 })).filter(
    (order) => ["usdt_trc20", "izichange_usdt"].includes(order.provider) && order.external_ref
  );
  for (const order of usdt) {
    const age = Date.now() - Date.parse(order.declared_at ?? order.created_date);
    const lastCheck = order.chain_checked_at ? Date.now() - Date.parse(order.chain_checked_at) : Infinity;
    if (age > 86_400_000 || lastCheck < 120_000 || order.chain_check?.ok) continue;
    await autoConfirmUsdt(service, order);
  }

  // PayPal orders approved but not captured (client closed the page before returning): capture them.
  const paypal = asList(await service.entities.PaymentOrder.filter({ provider: "paypal_checkout", status: "pending" }, { limit: 50 }));
  for (const order of paypal) {
    const age = Date.now() - Date.parse(order.created_date);
    if (!order.paypal_order_id || age < 120_000 || age > 3 * 3_600_000) continue;
    try {
      await confirmPaypalOrder(service, order);
    } catch (error) {
      console.error("paypal_sweep", order.reference, error?.message ?? error);
    }
  }

  await query("delete from sessions where expires_at < now()");
  await query("delete from auth_codes where expires_at < now() - interval '1 day'");
  await query("delete from login_attempts where created_at < now() - interval '1 day'");

  return summary;
}
