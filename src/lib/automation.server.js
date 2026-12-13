// Server side of trading bots and protected trades: activation of a protection on the first deposit, its
// settlement, the bot engine run by the risk sweep (every minute) and the performance fee.
import { createStore } from "@/lib/entities.server";
import { audit } from "@/lib/db.server";
import { getCandles } from "@/lib/market-data.server";
import { getPlatformSettings } from "@/lib/crm.server";
import { accountForRecord, loadAccount, round2 } from "@/lib/clients.server";
import { notifyUser } from "@/lib/notify.server";
import { getInstrument } from "@/lib/instruments";
import { requiredLotsForBonus } from "@/lib/wagering";
import { atr, botSignal, normalizeAutomation, protectionOffer } from "@/lib/automation";

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);
const TF_SECONDS = { M15: 900, H1: 3600, H4: 14400 };
const money = (value) => Number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export async function getAutomation(db) {
  const settings = await getPlatformSettings(db);
  return normalizeAutomation(settings?.automation ?? null);
}

// ---- Protected trades ------------------------------------------------------------------------------------

// Called when a deposit is credited. Only the client's first deposit, and only if the client opted in.
export async function activateProtection(service, order, credited, isFirstDeposit) {
  if (!isFirstDeposit || !order.protection_requested) return null;
  const { protection } = await getAutomation(service);
  const offer = protectionOffer(protection, credited);
  const owner = order.created_by_id;
  if (!offer) {
    await notifyUser(service, owner, {
      title: "Protection non activée",
      message: `Votre premier dépôt de $${money(credited)} est inférieur au minimum de $${money(protection.min_deposit)} requis pour la protection.`,
      category: "account",
      severity: "info",
      link: "/bots",
    });
    return null;
  }
  const now = new Date();
  const record = await service.entities.Protection.create({
    created_by_id: owner,
    status: "active",
    deposit_order_id: order.id,
    deposit_amount: round2(credited),
    capital: offer.capital,
    refund_pct: offer.refund_pct,
    premium: offer.premium,
    min_lots: offer.min_lots,
    payout: protection.payout,
    started_at: now.toISOString(),
    ends_at: new Date(now.getTime() + offer.window_days * 86_400_000).toISOString(),
  });
  if (offer.premium > 0) {
    const account = await loadAccount(service, owner);
    await service.entities.TradingAccount.increment(account.id, "balance", -offer.premium);
    await service.entities.Transaction.create({
      created_by_id: owner,
      type: "protection_fee",
      amount: -offer.premium,
      currency: "USD",
      method: "Protection",
      status: "completed",
      reference: `PRT-${record.id.slice(0, 8).toUpperCase()}`,
      note: `Prime de protection · capital protégé $${money(offer.capital)}`,
    });
  }
  await notifyUser(service, owner, {
    title: "Trades protégés activés",
    message: `$${money(offer.capital)} protégés pendant ${offer.window_days} jours : en cas de perte, ${offer.refund_pct} % de la perte vous est remboursé (jusqu'à $${money(offer.max_refund)}).`,
    category: "account",
    severity: "success",
    link: "/bots",
  });
  return record;
}

// Trading result since the start of the protection: closed trades, commissions and swaps (deposits,
// withdrawals and bonuses do not count).
async function protectionResult(service, protection) {
  const since = Date.parse(protection.started_at);
  // Real-money trading only: demo-account results never count towards a protection refund.
  const real = await loadAccount(service, protection.created_by_id, "real");
  const onReal = (row) => !row.account_id || row.account_id === real.id;
  const rows = asList(await service.entities.Transaction.filter({ created_by_id: protection.created_by_id }, { limit: 1000 })).filter(onReal);
  const result = rows
    .filter((row) => ["trade", "commission", "swap"].includes(row.type) && Date.parse(row.created_date) >= since)
    .reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const closed = asList(await service.entities.Position.filter({ created_by_id: protection.created_by_id, status: "closed" }, { limit: 1000 })).filter(onReal);
  const lots = closed
    .filter((position) => Date.parse(position.closed_at ?? position.updated_date) >= since && position.close_reason !== "demo_reset")
    .reduce((sum, position) => sum + Number(position.lots || 0), 0);
  return { result: round2(result), lots: Math.round(lots * 100) / 100 };
}

// Ends a protection (window over, or the client closes it): computes the refund and credits it, or sends it to
// the desk for approval.
export async function settleProtection(service, protection, { early = false } = {}) {
  if (protection.status !== "active") return protection;
  const { protection: rules } = await getAutomation(service);
  const { result, lots } = await protectionResult(service, protection);
  const loss = Math.min(Math.max(0, -result), Number(protection.capital));
  const eligible = lots >= Number(protection.min_lots || 0);
  const refund = eligible ? round2((loss * Number(protection.refund_pct)) / 100) : 0;
  const patch = {
    result,
    lots_traded: lots,
    loss: round2(loss),
    refund,
    settled_at: new Date().toISOString(),
    settled_early: early,
    status: refund <= 0 ? "settled" : rules.review_required ? "awaiting_review" : "settled",
  };
  const updated = await service.entities.Protection.update(protection.id, patch, { where: { status: "active" } });
  if (refund > 0 && !rules.review_required) await creditProtectionRefund(service, updated, refund, null);
  else {
    await notifyUser(service, protection.created_by_id, {
      title: "Protection terminée",
      message:
        refund > 0
          ? `Perte de trading de $${money(loss)} sur la période : un remboursement de $${money(refund)} (${protection.refund_pct} %) est en cours de validation par le desk.`
          : loss > 0 && !eligible
            ? `Perte de $${money(loss)} sur la période, mais le volume minimum de ${protection.min_lots} lot(s) n'a pas été atteint (${lots} lot(s)) : pas de remboursement.`
            : "Votre période de protection est terminée sans perte de trading : aucun remboursement n'est dû.",
      category: "account",
      severity: refund > 0 ? "success" : "info",
      link: "/bots",
    });
  }
  return updated;
}

export async function creditProtectionRefund(service, protection, amount, actor) {
  const owner = protection.created_by_id;
  const account = await loadAccount(service, owner);
  const value = round2(amount);
  if (protection.payout === "bonus") {
    const settings = await getPlatformSettings(service);
    await service.entities.TradingAccount.increment(account.id, "balance", value, {
      patch: {
        bonus_balance: round2(Number(account.bonus_balance ?? 0) + value),
        bonus_required_lots: round2(Number(account.bonus_required_lots ?? 0) + requiredLotsForBonus(value, settings)),
      },
    });
  } else {
    await service.entities.TradingAccount.increment(account.id, "balance", value);
  }
  await service.entities.Transaction.create({
    created_by_id: owner,
    type: "protection_refund",
    amount: value,
    currency: "USD",
    method: "Protection",
    status: "completed",
    reference: `PRF-${protection.id.slice(0, 8).toUpperCase()}`,
    note: `Remboursement protection · ${protection.refund_pct} % de la perte de $${money(protection.loss ?? 0)}`,
  });
  await service.entities.Protection.update(protection.id, { status: "refunded", refunded_at: new Date().toISOString(), refund: value });
  await audit(actor ?? { email: "système" }, "protection.refund", protection.id, { client: owner, amount: value });
  await notifyUser(service, owner, {
    title: "Remboursement de protection crédité",
    message: `$${money(value)} ont été crédités sur votre compte au titre de vos trades protégés${
      protection.payout === "bonus" ? " (crédit de trading soumis aux conditions de bonus)" : ""
    }.`,
    category: "payment",
    severity: "success",
    link: "/historique-financier",
  });
}

export async function runProtections(service) {
  const active = asList(await service.entities.Protection.filter({ status: "active" }, { limit: 500 }));
  for (const protection of active) {
    if (Date.parse(protection.ends_at) > Date.now()) continue;
    try {
      await settleProtection(service, protection);
    } catch (error) {
      if (error?.status !== 409) console.error("protection_settle", protection.id, error?.message ?? error);
    }
  }
}

// ---- Bots ------------------------------------------------------------------------------------------------

// Strategy used by a bot: a strategy of the catalogue, or the client's own settings (capped by the desk limits).
export function botStrategy(bot, rules) {
  if (bot.kind === "strategy") return rules.strategies.find((item) => item.id === bot.strategy_id && item.enabled) ?? null;
  if (bot.kind === "custom") {
    const params = bot.params ?? {};
    return {
      id: "custom",
      type: params.type ?? "trend",
      timeframe: params.timeframe ?? "H1",
      symbols: (params.symbols ?? []).filter((symbol) => rules.allowed_symbols.includes(symbol)),
      risk_pct: Math.min(Number(params.risk_pct ?? 1), rules.max_risk_pct),
      sl_atr: Number(params.sl_atr ?? 1.5),
      tp_atr: Number(params.tp_atr ?? 2),
      fast: Number(params.fast ?? 20),
      slow: Number(params.slow ?? 50),
      hours: params.hours ?? null,
      max_trades_day: Number(params.max_trades_day ?? 0),
    };
  }
  return null;
}

// Volume so that the stop-loss costs risk_pct % of the bot's allocation.
export function botLots(symbol, allocation, riskPct, stopDistance) {
  const inst = getInstrument(symbol);
  if (!inst || !stopDistance) return 0;
  const lossPerLot = (stopDistance / inst.pipSize) * inst.pipValue;
  const lots = Math.floor(((allocation * riskPct) / 100 / lossPerLot) * 100) / 100;
  return Math.min(50, lots);
}

const userStores = new Map();
async function storeFor(service, userId) {
  if (!userStores.has(userId)) {
    const user = await service.entities.User.get(userId);
    userStores.set(userId, { user, db: createStore({ user }) });
  }
  return userStores.get(userId);
}

async function stopBot(service, bot, reason, message) {
  const { settlePosition } = await import("@/lib/trading.server");
  const open = asList(await service.entities.Position.filter({ created_by_id: bot.created_by_id, status: "open", bot_id: bot.id }));
  for (const position of open) {
    try {
      await settlePosition(service, position, { reason: "bot" });
    } catch (error) {
      console.error("bot_stop_close", position.id, error?.message ?? error);
    }
  }
  await service.entities.Bot.update(bot.id, { status: "stopped", stopped_at: new Date().toISOString(), stop_reason: reason });
  if (message) {
    await notifyUser(service, bot.created_by_id, { title: "Bot arrêté", message, category: "trade", severity: "warning", link: "/bots" });
  }
}

export { stopBot };

async function runStrategyBot(service, bot, strategy, rules, candleCache, quotes) {
  const { placeMarketOrder, settlePosition } = await import("@/lib/trading.server");
  const seconds = TF_SECONDS[strategy.timeframe] ?? 3600;
  const now = new Date();
  if (strategy.hours && Number.isFinite(strategy.hours.from) && Number.isFinite(strategy.hours.to)) {
    const hour = now.getUTCHours();
    const inside = strategy.hours.from <= strategy.hours.to ? hour >= strategy.hours.from && hour < strategy.hours.to : hour >= strategy.hours.from || hour < strategy.hours.to;
    if (!inside) return;
  }
  const lastBars = { ...(bot.last_bars ?? {}) };
  let changed = false;
  const open = asList(await service.entities.Position.filter({ created_by_id: bot.created_by_id, status: "open", bot_id: bot.id }));
  const today = now.toISOString().slice(0, 10);
  let tradesToday = bot.trades_day === today ? Number(bot.trades_today ?? 0) : 0;

  for (const symbol of strategy.symbols) {
    const quote = quotes[symbol];
    if (!quote?.market_open || quote.source === "delayed") continue;
    const key = `${symbol}:${strategy.timeframe}`;
    if (!candleCache.has(key)) candleCache.set(key, await getCandles(symbol, strategy.timeframe, { count: 120 }).catch(() => []));
    // Only closed candles: the one still forming is ignored.
    const candles = candleCache.get(key).filter((candle) => candle.t + seconds * 1000 <= now.getTime());
    const lastClosed = candles.at(-1)?.t;
    if (!lastClosed || lastBars[symbol] === lastClosed) continue;
    lastBars[symbol] = lastClosed;
    changed = true;

    const signal = botSignal(strategy, candles);
    if (!signal) continue;
    const mine = open.filter((position) => position.symbol === symbol);
    // An opposite signal closes the bot's position on this instrument.
    for (const position of mine.filter((item) => item.side !== signal)) {
      try {
        await settlePosition(service, position, { reason: "bot" });
      } catch (error) {
        console.error("bot_close", position.id, error?.message ?? error);
      }
    }
    if (mine.some((item) => item.side === signal)) continue;
    if (open.length >= rules.max_positions) continue;
    if (strategy.max_trades_day && tradesToday >= strategy.max_trades_day) continue;
    const range = atr(candles, 14);
    if (!range) continue;
    const stop = range * strategy.sl_atr;
    const lots = botLots(symbol, Number(bot.allocation), strategy.risk_pct, stop);
    if (lots < 0.01) continue;
    const entry = quote.mid;
    try {
      const { user, db } = await storeFor(service, bot.created_by_id);
      const digits = getInstrument(symbol)?.digits ?? 5;
      const position = await placeMarketOrder(db, user, {
        symbol,
        side: signal,
        lots,
        stop_loss: Number((signal === "buy" ? entry - stop : entry + stop).toFixed(digits)),
        take_profit: Number((signal === "buy" ? entry + range * strategy.tp_atr : entry - range * strategy.tp_atr).toFixed(digits)),
        extra: { bot_id: bot.id, source: "bot" },
      }, await accountForRecord(service, bot));
      open.push(position);
      tradesToday += 1;
    } catch (error) {
      console.error("bot_open", bot.id, symbol, error?.message ?? error);
    }
  }
  if (changed) {
    await service.entities.Bot.update(bot.id, { last_bars: lastBars, last_run_at: now.toISOString(), trades_day: today, trades_today: tradesToday });
  }
}

// Copy trading: the follower mirrors the master's open positions opened after the bot started, scaled by the
// allocation / master balance ratio, and closes its copy when the master closes.
async function runCopyBot(service, bot, rules) {
  const { placeMarketOrder, settlePosition } = await import("@/lib/trading.server");
  const master = rules.masters.find((item) => item.user_id === bot.master_id && item.enabled);
  if (!master) return;
  const masterAccount = await loadAccount(service, master.user_id);
  // The master's real-money trades only (never their demo account).
  const masterOpen = asList(await service.entities.Position.filter({ created_by_id: master.user_id, status: "open" }, { limit: 200 })).filter(
    (position) => position.account_type !== "demo"
  );
  const mine = asList(await service.entities.Position.filter({ created_by_id: bot.created_by_id, status: "open", bot_id: bot.id }));
  const started = Date.parse(bot.started_at);

  for (const copy of mine) {
    if (!masterOpen.some((position) => position.id === copy.copy_of)) {
      try {
        await settlePosition(service, copy, { reason: "bot" });
      } catch (error) {
        console.error("copy_close", copy.id, error?.message ?? error);
      }
    }
  }
  const ratio = Number(bot.allocation) / Math.max(1, Number(masterAccount.balance));
  // Master trades that cannot be copied (too small for the allocation, limit reached, refused) are not retried.
  const skipped = [...(bot.skipped ?? [])];
  const skip = async (id) => {
    skipped.push(id);
    await service.entities.Bot.update(bot.id, { skipped: skipped.slice(-200) });
  };
  for (const source of masterOpen) {
    if (Date.parse(source.opened_at ?? source.created_date) < started) continue;
    if (mine.some((copy) => copy.copy_of === source.id)) continue;
    if (skipped.includes(source.id)) continue;
    const lots = Math.min(50, Math.floor(source.lots * ratio * 100) / 100);
    if (lots < 0.01 || mine.length >= rules.max_positions) {
      await skip(source.id);
      continue;
    }
    try {
      const { user, db } = await storeFor(service, bot.created_by_id);
      const position = await placeMarketOrder(db, user, {
        symbol: source.symbol,
        side: source.side,
        lots,
        stop_loss: source.stop_loss ?? undefined,
        take_profit: source.take_profit ?? undefined,
        extra: { bot_id: bot.id, copy_of: source.id, source: "copy" },
      }, await accountForRecord(service, bot));
      mine.push(position);
    } catch (error) {
      console.error("copy_open", bot.id, source.id, error?.message ?? error);
      await skip(source.id);
    }
  }
}

export async function runBots(service, quotes) {
  const { bots: rules } = await getAutomation(service);
  if (!rules.enabled) return;
  userStores.clear();
  const candleCache = new Map();
  const active = asList(await service.entities.Bot.filter({ status: "active" }, { limit: 500 }));
  for (const bot of active) {
    try {
      // Drawdown limit: the bot stops itself and closes its positions.
      if (Number(bot.realized ?? 0) <= -((Number(bot.allocation) * rules.max_drawdown_pct) / 100)) {
        await stopBot(service, bot, "drawdown", `Votre bot a atteint la perte maximale de ${rules.max_drawdown_pct} % de son allocation : il est arrêté et ses positions sont clôturées.`);
        continue;
      }
      if (bot.kind === "copy") await runCopyBot(service, bot, rules);
      else {
        const strategy = botStrategy(bot, rules);
        if (strategy?.symbols.length) await runStrategyBot(service, bot, strategy, rules, candleCache, quotes);
      }
    } catch (error) {
      console.error("bot_run", bot.id, error?.message ?? error);
    }
  }
}

// After a bot trade is closed: running result of the bot and performance fee on new profits (high-water mark).
export async function onBotTradeClosed(service, position, pnl) {
  if (!position.bot_id) return;
  const bot = await service.entities.Bot.get(position.bot_id).catch(() => null);
  if (!bot) return;
  const realized = round2(Number(bot.realized ?? 0) + pnl);
  const hwm = Number(bot.high_water ?? 0);
  const patch = { realized, trades: Number(bot.trades ?? 0) + 1, wins: Number(bot.wins ?? 0) + (pnl > 0 ? 1 : 0) };
  if (realized > hwm) {
    const { bots: rules } = await getAutomation(service);
    const fee = round2(((realized - hwm) * rules.performance_fee_pct) / 100);
    patch.high_water = realized;
    if (fee > 0) {
      const account = await accountForRecord(service, position);
      await service.entities.TradingAccount.increment(account.id, "balance", -fee);
      await service.entities.Transaction.create({
        created_by_id: position.created_by_id,
        account_id: account.id,
        type: "performance_fee",
        amount: -fee,
        currency: "USD",
        method: "Bot",
        status: "completed",
        reference: `PFE-${position.id.slice(0, 8).toUpperCase()}`,
        note: `Frais de performance ${rules.performance_fee_pct} % · nouveaux gains du bot $${money(realized - hwm)}`,
      });
      patch.fees_paid = round2(Number(bot.fees_paid ?? 0) + fee);
    }
  }
  await service.entities.Bot.update(bot.id, patch);
}
