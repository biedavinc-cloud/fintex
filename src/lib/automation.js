// Trading bots and protected trades: rules set in the back-office (PlatformSetting.automation), shared by the
// server and the browser. Defaults below apply until the desk saves its own.
import { INSTRUMENTS, getInstrument } from "@/lib/instruments";

// ---- Protected trades ------------------------------------------------------------------------------------
// On the client's first deposit only (opt-in): if trading loses money during the protection window, a share of
// the loss on the protected capital is refunded. The protected capital is capped; larger deposits are welcome
// but only the cap is protected.
export const DEFAULT_PROTECTION = {
  enabled: true,
  min_deposit: 500,
  max_protected: 50000,
  // Refund rate by size of the first deposit (the highest bracket reached applies).
  brackets: [
    { from: 500, pct: 50 },
    { from: 5000, pct: 65 },
    { from: 20000, pct: 80 },
  ],
  // Premium charged once at activation, % of the protected capital.
  premium_pct: 2,
  window_days: 30,
  // Volume to trade during the window to be refunded (lots); 0 = none.
  min_lots: 1,
  // "cash" (withdrawable) or "bonus" (trading credit, subject to the bonus rules).
  payout: "cash",
  // Every refund is approved by the desk before being credited.
  review_required: true,
};

// ---- Bots ------------------------------------------------------------------------------------------------
export const BOT_TYPES = {
  trend: "Suivi de tendance (croisement de moyennes)",
  mean_reversion: "Retour à la moyenne (RSI)",
  breakout: "Cassure de range (canal de Donchian)",
};
export const BOT_TIMEFRAMES = ["M15", "H1", "H4"];

export const DEFAULT_BOTS = {
  enabled: true,
  min_deposit: 250,
  // % of the bot's new profits (high-water mark), charged when a bot trade closes in profit.
  performance_fee_pct: 20,
  // Limits that no client setting can exceed.
  max_risk_pct: 3,
  max_positions: 5,
  max_drawdown_pct: 30,
  allowed_symbols: ["EUR/USD", "GBP/USD", "USD/JPY", "AUD/USD", "EUR/GBP", "XAU/USD", "XAG/USD", "BTC/USD", "ETH/USD"],
  strategies: [
    {
      id: "prudent",
      name: "Prudent",
      description: "Suit les tendances de fond sur les grandes paires de devises, peu de trades, risque faible par trade.",
      risk_level: "Faible",
      type: "trend",
      timeframe: "H4",
      symbols: ["EUR/USD", "GBP/USD", "USD/JPY"],
      risk_pct: 0.5,
      sl_atr: 2,
      tp_atr: 3,
      fast: 20,
      slow: 50,
      enabled: true,
    },
    {
      id: "equilibre",
      name: "Équilibré",
      description: "Combine devises et or, entrées sur les retours à la moyenne en tendance établie.",
      risk_level: "Modéré",
      type: "mean_reversion",
      timeframe: "H1",
      symbols: ["EUR/USD", "AUD/USD", "XAU/USD"],
      risk_pct: 1,
      sl_atr: 1.5,
      tp_atr: 2,
      fast: 14,
      slow: 50,
      enabled: true,
    },
    {
      id: "dynamique",
      name: "Dynamique",
      description: "Joue les cassures de range sur l'or et la crypto : plus de trades, plus de volatilité.",
      risk_level: "Élevé",
      type: "breakout",
      timeframe: "H1",
      symbols: ["XAU/USD", "BTC/USD", "ETH/USD"],
      risk_pct: 2,
      sl_atr: 1.5,
      tp_atr: 3,
      fast: 20,
      slow: 50,
      enabled: true,
    },
  ],
  // Copy trading: accounts designated by the desk ({ user_id, name, description }).
  masters: [],
};

const num = (value, fallback, min = -Infinity, max = Infinity) =>
  Number.isFinite(Number(value)) ? Math.min(max, Math.max(min, Number(value))) : fallback;
const symbolsIn = (list, fallback) => {
  const valid = (Array.isArray(list) ? list : []).filter((symbol) => getInstrument(symbol));
  return valid.length ? [...new Set(valid)] : fallback;
};

export function normalizeProtection(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const d = DEFAULT_PROTECTION;
  const brackets = (Array.isArray(source.brackets) && source.brackets.length ? source.brackets : d.brackets)
    .map((item) => ({ from: num(item.from, 0, 0), pct: num(item.pct, 0, 0, 100) }))
    .sort((a, b) => a.from - b.from);
  return {
    enabled: source.enabled ?? d.enabled,
    min_deposit: num(source.min_deposit, d.min_deposit, 0),
    max_protected: num(source.max_protected, d.max_protected, 0),
    brackets,
    premium_pct: num(source.premium_pct, d.premium_pct, 0, 50),
    window_days: Math.round(num(source.window_days, d.window_days, 1, 365)),
    min_lots: num(source.min_lots, d.min_lots, 0, 10000),
    payout: source.payout === "bonus" ? "bonus" : "cash",
    review_required: source.review_required ?? d.review_required,
  };
}

// Terms offered on a first deposit of `amount`, or null if not eligible.
export function protectionOffer(protection, amount) {
  if (!protection.enabled || Number(amount) < protection.min_deposit) return null;
  const bracket = [...protection.brackets].reverse().find((item) => Number(amount) >= item.from);
  if (!bracket || bracket.pct <= 0) return null;
  const capital = Math.min(Number(amount), protection.max_protected);
  return {
    capital: Math.round(capital * 100) / 100,
    refund_pct: bracket.pct,
    premium: Math.round(capital * protection.premium_pct) / 100,
    window_days: protection.window_days,
    max_refund: Math.round(capital * bracket.pct) / 100,
    min_lots: protection.min_lots,
  };
}

export function normalizeBots(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const d = DEFAULT_BOTS;
  const allowed = symbolsIn(source.allowed_symbols, d.allowed_symbols);
  const strategies = (Array.isArray(source.strategies) && source.strategies.length ? source.strategies : d.strategies)
    .filter((item) => item && typeof item.id === "string" && /^[a-z0-9_-]{2,30}$/.test(item.id))
    .map((item) => ({
      id: item.id,
      name: String(item.name ?? item.id).slice(0, 60),
      description: String(item.description ?? "").slice(0, 300),
      risk_level: String(item.risk_level ?? "").slice(0, 20),
      type: BOT_TYPES[item.type] ? item.type : "trend",
      timeframe: BOT_TIMEFRAMES.includes(item.timeframe) ? item.timeframe : "H1",
      symbols: symbolsIn(item.symbols, allowed.slice(0, 1)),
      risk_pct: num(item.risk_pct, 1, 0.1, 10),
      sl_atr: num(item.sl_atr, 1.5, 0.3, 10),
      tp_atr: num(item.tp_atr, 2, 0.3, 20),
      fast: Math.round(num(item.fast, 20, 2, 200)),
      slow: Math.round(num(item.slow, 50, 3, 400)),
      enabled: item.enabled !== false,
    }));
  const masters = (Array.isArray(source.masters) ? source.masters : [])
    .filter((item) => item && typeof item.user_id === "string")
    .map((item) => ({
      user_id: item.user_id.slice(0, 64),
      name: String(item.name ?? "Trader").slice(0, 60),
      description: String(item.description ?? "").slice(0, 300),
      enabled: item.enabled !== false,
    }));
  return {
    enabled: source.enabled ?? d.enabled,
    min_deposit: num(source.min_deposit, d.min_deposit, 0),
    performance_fee_pct: num(source.performance_fee_pct, d.performance_fee_pct, 0, 50),
    max_risk_pct: num(source.max_risk_pct, d.max_risk_pct, 0.1, 10),
    max_positions: Math.round(num(source.max_positions, d.max_positions, 1, 20)),
    max_drawdown_pct: num(source.max_drawdown_pct, d.max_drawdown_pct, 5, 100),
    allowed_symbols: allowed,
    strategies,
    masters,
  };
}

export const normalizeAutomation = (raw) => ({
  protection: normalizeProtection(raw?.protection),
  bots: normalizeBots(raw?.bots),
});

export const ALL_SYMBOLS = INSTRUMENTS.map((inst) => inst.symbol);

// ---- Indicators (on candles { t, o, h, l, c }) -----------------------------------------------------------
export function ema(values, period) {
  const k = 2 / (period + 1);
  const out = [];
  values.forEach((value, index) => out.push(index === 0 ? value : value * k + out[index - 1] * (1 - k)));
  return out;
}

export function rsi(values, period = 14) {
  if (values.length <= period) return [];
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i += 1) {
    const change = values[i] - values[i - 1];
    if (change > 0) gain += change;
    else loss -= change;
  }
  gain /= period;
  loss /= period;
  const out = new Array(period).fill(null);
  out.push(loss === 0 ? 100 : 100 - 100 / (1 + gain / loss));
  for (let i = period + 1; i < values.length; i += 1) {
    const change = values[i] - values[i - 1];
    gain = (gain * (period - 1) + Math.max(change, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-change, 0)) / period;
    out.push(loss === 0 ? 100 : 100 - 100 / (1 + gain / loss));
  }
  return out;
}

export function atr(candles, period = 14) {
  if (candles.length <= period) return null;
  const ranges = candles.slice(1).map((candle, index) => {
    const prev = candles[index].c;
    return Math.max(candle.h - candle.l, Math.abs(candle.h - prev), Math.abs(candle.l - prev));
  });
  const recent = ranges.slice(-period);
  return recent.reduce((sum, value) => sum + value, 0) / recent.length;
}

// Signal on the last closed candle: "buy", "sell" or null.
export function botSignal(strategy, candles) {
  if (candles.length < Math.max(strategy.slow, 30) + 2) return null;
  const closes = candles.map((candle) => candle.c);
  const last = closes.length - 1;
  if (strategy.type === "trend") {
    const fast = ema(closes, strategy.fast);
    const slow = ema(closes, strategy.slow);
    if (fast[last - 1] <= slow[last - 1] && fast[last] > slow[last]) return "buy";
    if (fast[last - 1] >= slow[last - 1] && fast[last] < slow[last]) return "sell";
    return null;
  }
  if (strategy.type === "mean_reversion") {
    // RSI leaving the oversold / overbought zone, in the direction of the slow trend.
    const values = rsi(closes, strategy.fast || 14);
    const trend = ema(closes, strategy.slow);
    if (values[last - 1] < 30 && values[last] >= 30 && closes[last] > trend[last]) return "buy";
    if (values[last - 1] > 70 && values[last] <= 70 && closes[last] < trend[last]) return "sell";
    return null;
  }
  // Breakout of the previous `fast` candles' range.
  const window = candles.slice(-(strategy.fast + 1), -1);
  const high = Math.max(...window.map((candle) => candle.h));
  const low = Math.min(...window.map((candle) => candle.l));
  if (closes[last] > high && closes[last - 1] <= high) return "buy";
  if (closes[last] < low && closes[last - 1] >= low) return "sell";
  return null;
}
