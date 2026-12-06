import { useEffect, useState } from "react";
import { INSTRUMENTS } from "@/lib/instruments";
import { TICK_MS, midPrice } from "@/lib/market";

const BASE = INSTRUMENTS.reduce((acc, inst) => {
  acc[inst.symbol] = inst.price;
  return acc;
}, {});

// Live quotes from the desk feed (src/lib/market.js), the same prices the server fills orders at.
// The first render uses reference prices so server and client markup match; ticks start after hydration.
export function useLivePrices(symbols, interval = TICK_MS) {
  const key = symbols.join(",");
  const [prices, setPrices] = useState(() =>
    symbols.reduce((acc, symbol) => {
      acc[symbol] = BASE[symbol];
      return acc;
    }, {})
  );

  useEffect(() => {
    const list = key.split(",").filter(Boolean);
    const update = () => {
      const now = Date.now();
      setPrices(
        list.reduce((acc, symbol) => {
          acc[symbol] = midPrice(symbol, now) ?? BASE[symbol];
          return acc;
        }, {})
      );
    };
    update();
    const id = setInterval(update, Math.max(interval, 500));
    return () => clearInterval(id);
  }, [key, interval]);

  return prices;
}

export { BASE as BASE_PRICES };
