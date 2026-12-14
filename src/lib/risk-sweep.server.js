// Scheduled risk engine (Cron Trigger, every minute): executes stop-loss / take-profit and pending orders
// against the desk feed even when the client's browser is closed, then purges expired sessions and codes.
import { query } from "@/lib/db.server";
import { createStore } from "@/lib/entities.server";
import { exitFromQuote, pendingReached, riskTrigger } from "@/lib/market";
import { getStoredQuotes, refreshMarketData } from "@/lib/market-data.server";
import { executePendingOrder } from "@/lib/pending.server";
import { chargeCost, settlePosition } from "@/lib/trading.server";
import { swapNights, swapPerLotPerNight } from "@/lib/pricing";
import { positionPnl, requiredMargin } from "@/lib/instruments";
import { accountForRecord, isDemo } from "@/lib/clients.server";
import { notifyUser } from "@/lib/notify.server";
import { autoConfirmUsdt, confirmHostedOrder, confirmPaypalOrder } from "@/lib/deposits.server";

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);

// Margin call at 100 % margin level (equity / used margin), stop-out at 50 %: the most losing position is
// closed until the level is back above the stop-out, so that losses never exceed the client's funds.
export const MARGIN_CALL_LEVEL = 1;
export const STOP_OUT_LEVEL = 0.5;

async function runStopOut(service, quotes, summary) {
  const open = asList(await service.entities.Position.filter({ status: "open" }, { limit: 1000 }));
  // Margin is computed per trading account (real and demo are independent).
  const byAccount = new Map();
  for (const position of open) {
    const key = position.account_id ?? `real:${position.created_by_id}`;
    byAccount.set(key, [...(byAccount.get(key) ?? []), position]);
  }

  for (const positions of byAccount.values()) {
    const userId = positions[0].created_by_id;
    try {
      const account = await accountForRecord(service, positions[0]);
      let remaining = positions.slice();
      for (let guard = 0; guard < 20 && remaining.length; guard += 1) {
        const valued = remaining.map((position) => {
          const quote = quotes[position.symbol];
          const exit = quote?.market_open && quote.source !== "delayed" && quote.age <= 60 ? exitFromQuote(position, quote, account.tier) : null;
          return { position, pnl: exit == null ? 0 : positionPnl(position, exit), tradable: exit != null };
        });
        const balance = Number((guard === 0 ? account : await service.entities.TradingAccount.get(account.id)).balance ?? 0);
        const used = remaining.reduce((sum, position) => sum + requiredMargin(position.symbol, position.lots, position.entry_price), 0);
        if (used <= 0) break;
        const level = (balance + valued.reduce((sum, item) => sum + item.pnl, 0)) / used;

        if (level <= STOP_OUT_LEVEL) {
          const worst = valued.filter((item) => item.tradable).sort((a, b) => a.pnl - b.pnl)[0];
          if (!worst) break;
          await settlePosition(service, worst.position, {
            reason: "stop_out",
            notify: ({ pnl }) => ({
              title: "Stop-out : position clôturée",
              message: `Niveau de marge sous ${STOP_OUT_LEVEL * 100} % : ${worst.position.symbol} clôturée automatiquement, résultat ${
                pnl >= 0 ? "+" : "−"
              }$${Math.abs(pnl).toFixed(2)}.`,
              category: "trade",
              severity: "warning",
              link: "/historique-positions",
              email: !isDemo(account),
            }),
          });
          summary.closed += 1;
          remaining = remaining.filter((position) => position.id !== worst.position.id);
          continue;
        }

        if (level < MARGIN_CALL_LEVEL) {
          const last = account.margin_call_at ? Date.parse(account.margin_call_at) : 0;
          if (Date.now() - last > 3_600_000) {
            await service.entities.TradingAccount.update(account.id, { margin_call_at: new Date().toISOString() });
            await notifyUser(service, userId, {
              title: isDemo(account) ? "Appel de marge (compte démo)" : "Appel de marge",
              message: `Votre niveau de marge est de ${Math.round(level * 100)} %. En dessous de ${
                STOP_OUT_LEVEL * 100
              } %, vos positions les plus perdantes sont clôturées automatiquement. Déposez des fonds ou réduisez votre exposition.`,
              category: "trade",
              severity: "warning",
              link: "/gestion-risques",
              // Real money: also by email, with the figures, and to the client's CRM agent.
              email: !isDemo(account),
              highlight: { label: "Niveau de marge", value: `${Math.round(level * 100)} %`, hint: `Stop-out à ${STOP_OUT_LEVEL * 100} %` },
            });
            if (!isDemo(account)) {
              const { dispatchCrmEvent } = await import("@/lib/crm.server");
              await dispatchCrmEvent(null, "position.margin_call", {
                client_id: userId,
                account: { id: account.id, balance, margin_level_pct: Math.round(level * 100), used_margin: Math.round(used * 100) / 100 },
              });
            }
          }
        }
        break;
      }
    } catch (error) {
      if (error?.status !== 409) {
        summary.errors += 1;
        console.error("risk_sweep_stopout", userId, error?.message ?? error);
      }
    }
  }
}

// Overnight financing at the 22:00 UTC rollover: each open position opened before the rollover is charged
// once per day (three nights on the triple-swap day, every night for crypto), at the rate set in the back-office.
export const ROLLOVER_HOUR_UTC = 22;

async function runSwaps(service, quotes, summary) {
  const now = new Date();
  if (now.getUTCHours() < ROLLOVER_HOUR_UTC) return;
  const day = now.toISOString().slice(0, 10);
  const rollover = Date.parse(`${day}T${String(ROLLOVER_HOUR_UTC).padStart(2, "0")}:00:00Z`);
  const open = asList(await service.entities.Position.filter({ status: "open" }, { limit: 1000 }));
  const accounts = new Map();
  for (const position of open) {
    if (position.swap_date === day) continue;
    const key = position.account_id ?? `real:${position.created_by_id}`;
    if (!accounts.has(key)) accounts.set(key, await accountForRecord(service, position));
    // Swap-free (Islamic) accounts: no overnight financing.
    if (accounts.get(key)?.swap_free) continue;
    if (Date.parse(position.opened_at ?? position.created_date) >= rollover) continue;
    const nights = swapNights(position.symbol, now);
    const price = quotes[position.symbol]?.mid ?? position.entry_price;
    const amount = Math.round(swapPerLotPerNight(position.symbol, position.side, price) * position.lots * nights * 100) / 100;
    try {
      // Conditional on the previous swap date, so that two sweeps never charge the same night twice.
      await service.entities.Position.update(
        position.id,
        { swap_date: day, swap: Math.round((Number(position.swap ?? 0) + amount) * 100) / 100 },
        { where: { status: "open", swap_date: position.swap_date ?? null } }
      );
      if (amount) {
        const account = accounts.get(key);
        await chargeCost(service, account.id, position.created_by_id, amount, "swap", position, `Swap (${nights} nuit${nights > 1 ? "s" : ""})`);
        summary.swaps = (summary.swaps ?? 0) + 1;
      }
    } catch (error) {
      if (error?.status !== 409) console.error("risk_sweep_swap", position.id, error?.message ?? error);
    }
  }
}

// `refresh`: only the cron path refreshes quotes itself; a sweep started by a request uses the stored quotes
// (refreshed by the quote polling), to stay within the per-request subrequest budget.
export async function runRiskSweep({ refresh = false } = {}) {
  const service = createStore({ service: true });
  const summary = { closed: 0, triggered: 0, errors: 0 };

  if (refresh) await refreshMarketData();
  const quotes = await getStoredQuotes();

  const open = asList(await service.entities.Position.filter({ status: "open" }, { limit: 1000 }));
  for (const position of open) {
    if (!position.stop_loss && !position.take_profit) continue;
    const quote = quotes[position.symbol];
    if (!quote?.market_open || quote.source === "delayed" || quote.age > 60) continue;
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

  await runSwaps(service, quotes, summary);
  try {
    const { runBots, runProtections } = await import("@/lib/automation.server");
    await runBots(service, quotes);
    await runProtections(service);
  } catch (error) {
    console.error("automation_sweep", error?.message ?? error);
  }
  await runStopOut(service, quotes, summary);

  const pending = asList(await service.entities.PendingOrder.filter({ status: "pending" }, { limit: 1000 }));
  const users = new Map();
  for (const order of pending) {
    const quote = quotes[order.symbol];
    if (!quote?.market_open || quote.source === "delayed" || quote.age > 60 || !pendingReached(order, quote.mid)) continue;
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
  const hosted = [];
  for (const provider of ["payunit", "korapay", "zota", "cpay"]) {
    hosted.push(...asList(await service.entities.PaymentOrder.filter({ provider, status: "pending" }, { limit: 30 })));
  }
  for (const order of hosted) {
    if (!order.psp_transaction_id || Date.now() - Date.parse(order.created_date) > 86_400_000) continue;
    if (Date.now() - Date.parse(order.created_date) < 60_000) continue;
    try {
      await confirmHostedOrder(service, order);
    } catch (error) {
      console.error("psp_sweep", order.provider, order.reference, error?.message ?? error);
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
