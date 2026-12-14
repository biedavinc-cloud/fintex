// Pricing rules shared by the browser and the server. Quotes come from the live feed
// (src/lib/market-data.server.js, served to the browser by /api/quotes); this file never invents a price.
import { getInstrument } from "@/lib/instruments";
import { spreadPrice } from "@/lib/pricing";

export const QUOTE_POLL_MS = 1000;

// Desk bid/ask around the market mid: the tier's spread set in the back-office (never below the minimum
// share of the margin), centred on the mid. A raw market spread wider than the desk spread is passed through.
export function deskBidAsk(symbol, quote, tier = "prime") {
  const inst = getInstrument(symbol);
  if (!inst || !quote?.mid) return null;
  const half = spreadPrice(symbol, tier, quote.mid) / 2;
  const marketHalf = quote.bid && quote.ask ? (quote.ask - quote.bid) / 2 : 0;
  const spread = Math.max(half, marketHalf);
  const digits = inst.digits ?? 5;
  return {
    bid: Number((quote.mid - spread).toFixed(digits)),
    ask: Number((quote.mid + spread).toFixed(digits)),
  };
}

// Buys fill at the ask, sells at the bid. Closing a position is the opposite side.
export function fillFromQuote(symbol, side, quote, tier) {
  const prices = deskBidAsk(symbol, quote, tier);
  if (!prices) return null;
  return side === "buy" ? prices.ask : prices.bid;
}

export const exitFromQuote = (position, quote, tier) =>
  fillFromQuote(position.symbol, position.side === "buy" ? "sell" : "buy", quote, tier ?? position.account_tier);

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
