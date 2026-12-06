// Desk price feed. Deterministic in time: the browser and the server compute the same quote for the same
// instant, so the server can price every fill itself instead of trusting a price sent by the client.
import { INSTRUMENTS, bidAsk, getInstrument } from "@/lib/instruments";

export const TICK_MS = 1600;

// FNV-1a hash → stable per-symbol phases and per-tick noise.
function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const unit = (seed) => (hash(seed) % 100000) / 50000 - 1; // [-1, 1)

export function midPrice(symbol, timeMs = Date.now()) {
  const inst = getInstrument(symbol);
  if (!inst) return null;
  const tick = Math.floor(timeMs / TICK_MS);
  const phase = (n) => (hash(`${symbol}:${n}`) % 6283) / 1000;
  const wave =
    0.9 * Math.sin(tick / 37 + phase(1)) +
    0.6 * Math.sin(tick / 13 + phase(2)) +
    0.4 * Math.sin(tick / 5.3 + phase(3)) +
    0.5 * unit(`${symbol}#${tick}`);
  const value = inst.price * (1 + inst.volatility * wave);
  const rounded = Math.round(value / inst.pipSize) * inst.pipSize;
  return Number(rounded.toFixed(inst.digits ?? 6));
}

// Execution price for a side: buys fill at the ask, sells at the bid. Closing reverses the side.
export function fillPrice(symbol, side, tier = "prime", timeMs = Date.now()) {
  const mid = midPrice(symbol, timeMs);
  if (mid === null) return null;
  const { bid, ask } = bidAsk(symbol, mid, String(tier || "prime").toLowerCase());
  const inst = getInstrument(symbol);
  return Number((side === "buy" ? ask : bid).toFixed(inst.digits ?? 6));
}

export const exitPrice = (position, tier, timeMs) => fillPrice(position.symbol, position.side === "buy" ? "sell" : "buy", tier, timeMs);

export function snapshot(symbols = INSTRUMENTS.map((inst) => inst.symbol), timeMs = Date.now()) {
  return Object.fromEntries(symbols.map((symbol) => [symbol, midPrice(symbol, timeMs)]));
}

// Has a stop-loss / take-profit been reached at the given exit price?
export function riskTrigger(position, exit) {
  if (!exit) return null;
  const isBuy = position.side === "buy";
  if (position.stop_loss && (isBuy ? exit <= position.stop_loss : exit >= position.stop_loss)) return "stop_loss";
  if (position.take_profit && (isBuy ? exit >= position.take_profit : exit <= position.take_profit)) return "take_profit";
  return null;
}

export function pendingReached(order, mid) {
  if (!mid) return false;
  if (order.order_type === "limit") return order.side === "buy" ? mid <= order.trigger_price : mid >= order.trigger_price;
  return order.side === "buy" ? mid >= order.trigger_price : mid <= order.trigger_price;
}
