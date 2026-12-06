import { useEffect, useState } from "react";
import { INSTRUMENTS } from "@/lib/instruments";

const BASE = INSTRUMENTS.reduce((acc, inst) => {
  acc[inst.symbol] = inst.price;
  return acc;
}, {});

const SPECS = INSTRUMENTS.reduce((acc, inst) => {
  acc[inst.symbol] = { volatility: inst.volatility, pipSize: inst.pipSize };
  return acc;
}, {});

export function useLivePrices(symbols, interval = 1600) {
  const key = symbols.join(",");
  const [prices, setPrices] = useState(() =>
    symbols.reduce((acc, symbol) => {
      acc[symbol] = BASE[symbol];
      return acc;
    }, {})
  );

  useEffect(() => {
    const list = key.split(",");
    setPrices(
      list.reduce((acc, symbol) => {
        acc[symbol] = BASE[symbol];
        return acc;
      }, {})
    );
    const id = setInterval(() => {
      setPrices((prev) => {
        const next = { ...prev };
        list.forEach((symbol) => {
          const spec = SPECS[symbol];
          if (!spec) return;
          const base = BASE[symbol];
          const current = next[symbol] ?? base;
          const drift = (base - current) * 0.08;
          const step = base * spec.volatility * (Math.random() - 0.5) * 2;
          const value = current + step + drift;
          const rounded = Math.round(value / spec.pipSize) * spec.pipSize;
          next[symbol] = Number(rounded.toFixed(6));
        });
        return next;
      });
    }, interval);
    return () => clearInterval(id);
  }, [key, interval]);

  return prices;
}

export { BASE as BASE_PRICES };