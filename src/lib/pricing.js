// Desk pricing, set by the super admin (Back-office → Tarification) and shared by the server and the browser:
// spreads per instrument and account tier, a minimum spread expressed as a share of the margin of the trade,
// commission per lot and swaps (overnight financing) per instrument.
//
// The server loads it from PlatformSetting.pricing (lib/pricing.server.js); the browser receives it in the page
// (window.__FX_PRICING__) and with every /api/quotes response, so the prices shown are the prices executed.
import { INSTRUMENTS, getInstrument } from "@/lib/instruments";

export const PRICING_TIERS = ["prime", "pro", "elite"];

// Overnight financing, in % per year of the position's notional value, charged each night (long / short).
const DEFAULT_SWAP_BY_CLASS = {
  Forex: { long: 3, short: 1.5 },
  Indices: { long: 4, short: 2 },
  Metals: { long: 4, short: 2 },
  Energies: { long: 5, short: 3 },
  Crypto: { long: 18, short: 18 },
  Stocks: { long: 5, short: 3 },
};

export const DEFAULT_PRICING = {
  // Minimum spread: the cost of the spread at opening is at least this share of the margin of the trade
  // (0 = off; a safety net the desk can raise).
  min_spread_margin_pct: 0,
  // Commission in USD per lot, charged at opening and at closing (per side), by tier. Prime and Pro are
  // spread-only accounts; Elite is a raw-spread account with a commission, as on the main retail brokers.
  commission: { prime: 0, pro: 0, elite: 3.5 },
  // Spreads per instrument and tier (pips / points), overriding the instrument defaults.
  spreads: {},
  // Swaps per instrument: { long, short } in % per year of the notional (positive = charged to the client).
  swaps: {},
  // Night when three days of swap are charged (weekend), for markets closed on weekends. 3 = Wednesday.
  triple_swap_day: 3,
  // Market execution: maximum slippage accepted between the price the client saw and the fill, in basis
  // points of the price (0.01 %) per asset class; the client may tighten it, or widen it up to
  // client_max_factor × the desk value. Beyond it the order is refused with the new price (requote).
  execution: {
    deviation_bp: { Forex: 2, Metals: 5, Indices: 3, Energies: 5, Crypto: 10, Stocks: 5 },
    client_max_factor: 5,
    // Price improvement (the market moved in the client's favour) is given to the client.
    positive_slippage: true,
    // An order is never filled on a quote older than this (seconds).
    max_quote_age_s: 5,
  },
};

export const EXECUTION_CLASSES = ["Forex", "Metals", "Indices", "Energies", "Crypto", "Stocks"];

function normalizeExecution(raw) {
  const base = DEFAULT_PRICING.execution;
  const source = raw && typeof raw === "object" ? raw : {};
  return {
    deviation_bp: Object.fromEntries(
      EXECUTION_CLASSES.map((cls) => [cls, Math.min(500, Math.max(0, finite(source.deviation_bp?.[cls], base.deviation_bp[cls])))])
    ),
    client_max_factor: Math.min(20, Math.max(1, finite(source.client_max_factor, base.client_max_factor))),
    positive_slippage: source.positive_slippage === undefined ? base.positive_slippage : Boolean(source.positive_slippage),
    max_quote_age_s: Math.min(60, Math.max(1, finite(source.max_quote_age_s, base.max_quote_age_s))),
  };
}

const finite = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);

export function normalizePricing(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const spreads = {};
  const swaps = {};
  for (const inst of INSTRUMENTS) {
    const spread = source.spreads?.[inst.symbol];
    if (spread) {
      spreads[inst.symbol] = Object.fromEntries(
        PRICING_TIERS.map((tier) => [tier, Math.max(0, finite(spread[tier], inst.spreads[tier]))])
      );
    }
    const swap = source.swaps?.[inst.symbol];
    if (swap) swaps[inst.symbol] = { long: finite(swap.long, 0), short: finite(swap.short, 0) };
  }
  return {
    min_spread_margin_pct: Math.min(100, Math.max(0, finite(source.min_spread_margin_pct, DEFAULT_PRICING.min_spread_margin_pct))),
    commission: Object.fromEntries(
      PRICING_TIERS.map((tier) => [tier, Math.max(0, finite(source.commission?.[tier], DEFAULT_PRICING.commission[tier]))])
    ),
    spreads,
    swaps,
    triple_swap_day: Math.min(6, Math.max(0, Math.round(finite(source.triple_swap_day, DEFAULT_PRICING.triple_swap_day)))),
    execution: normalizeExecution(source.execution),
  };
}

let current = normalizePricing(typeof window !== "undefined" ? window.__FX_PRICING__ : null);
let version = JSON.stringify(current);

export const getPricing = () => current;

// Returns true when the pricing changed.
export function setPricing(raw) {
  const next = normalizePricing(raw);
  const key = JSON.stringify(next);
  if (key === version) return false;
  current = next;
  version = key;
  return true;
}

const tierKey = (tier) => {
  const key = String(tier || "prime").toLowerCase();
  return PRICING_TIERS.includes(key) ? key : "prime";
};

// Spread set for an instrument and tier, in pips / points (before the minimum rule).
export function configuredSpread(symbol, tier) {
  const inst = getInstrument(symbol);
  if (!inst) return 0;
  const key = tierKey(tier);
  return current.spreads[symbol]?.[key] ?? inst.spreads[key] ?? inst.spreads.prime;
}

// USD value of one lot (notional), from the instrument's pip value: works for any quote currency.
export function notionalPerLot(symbol, price) {
  const inst = getInstrument(symbol);
  if (!inst || !price) return 0;
  return (Number(price) * inst.pipValue) / inst.pipSize;
}

// Smallest spread (in price units) so that its cost is min_spread_margin_pct % of the margin of the trade:
// spread cost = lots × spread × pipValue / pipSize, margin = lots × price × pipValue / pipSize × marginRate.
export function minimumSpreadPrice(symbol, mid) {
  const inst = getInstrument(symbol);
  if (!inst || !mid) return 0;
  return (current.min_spread_margin_pct / 100) * inst.marginRate * Number(mid);
}

// Spread applied, in price units: the larger of the configured spread and the minimum rule.
export function spreadPrice(symbol, tier, mid) {
  const inst = getInstrument(symbol);
  if (!inst) return 0;
  return Math.max(configuredSpread(symbol, tier) * inst.pipSize, minimumSpreadPrice(symbol, mid ?? inst.price));
}

// Spread applied, in pips / points, for display.
export function spreadPips(symbol, tier, mid) {
  const inst = getInstrument(symbol);
  if (!inst) return 0;
  const pips = spreadPrice(symbol, tier, mid) / inst.pipSize;
  return pips >= 100 ? Math.round(pips) : Math.round(pips * 10) / 10;
}

export const formatSpread = (symbol, tier, mid) => {
  const inst = getInstrument(symbol);
  const unit = inst && ["Indices", "Crypto", "Energies"].includes(inst.assetClass) ? "pts" : "pips";
  return `${spreadPips(symbol, tier, mid).toLocaleString("en-US")} ${unit}`;
};

export const commissionPerLot = (tier) => current.commission[tierKey(tier)] ?? 0;

// Swap rate of an instrument, % per year of the notional.
export function swapRate(symbol, side) {
  const inst = getInstrument(symbol);
  if (!inst) return 0;
  const set = current.swaps[symbol] ?? DEFAULT_SWAP_BY_CLASS[inst.assetClass] ?? { long: 0, short: 0 };
  return side === "buy" || side === "long" ? set.long : set.short;
}

// Swap of one night for one lot, in USD (positive = charged to the client).
export function swapPerLotPerNight(symbol, side, price) {
  return (notionalPerLot(symbol, price) * swapRate(symbol, side)) / 100 / 360;
}

// Crypto trades every day; other markets roll over on weekdays, with three nights on the triple-swap day.
export function swapNights(symbol, date) {
  const inst = getInstrument(symbol);
  if (!inst) return 0;
  if (inst.assetClass === "Crypto") return 1;
  const day = date.getUTCDay();
  if (day === 0 || day === 6) return 0;
  return day === current.triple_swap_day ? 3 : 1;
}

// Desk bid / ask around a mid price for a tier (display and execution use the same spread).
export function bidAsk(symbol, price, tier = "prime") {
  const half = spreadPrice(symbol, tier, price) / 2;
  return { bid: Number(price) - half, ask: Number(price) + half };
}

// "Aucune" or "$3.00 / lot", for the account comparison tables.
export const commissionLabel = (tier) => {
  const value = commissionPerLot(tier);
  return value > 0 ? `$${value.toFixed(2)} / lot` : "Aucune";
};

// Slippage tolerance of an instrument at a given price: desk default and client maximum, in pips / points.
export function deviationPips(symbol, price) {
  const inst = getInstrument(symbol);
  if (!inst || !price) return { standard: 0, max: 0 };
  const bp = current.execution.deviation_bp[inst.assetClass] ?? 5;
  const standard = Math.max(1, Math.round((Number(price) * bp) / 10000 / inst.pipSize));
  return { standard, max: Math.max(standard, Math.round(standard * current.execution.client_max_factor)) };
}

export const executionRules = () => current.execution;
