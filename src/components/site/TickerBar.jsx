import { useEffect, useMemo, useState } from "react";
import { useLiveChanges, useLivePrices } from "@/hooks/useLivePrices";
import { INSTRUMENTS, formatPrice, formatChange } from "@/lib/instruments";

const SYMBOLS = INSTRUMENTS.map((instrument) => instrument.symbol);

export default function TickerBar({ tone = "dark" }) {
  const prices = useLivePrices(SYMBOLS);
  const changes = useLiveChanges();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const items = useMemo(() => [...INSTRUMENTS, ...INSTRUMENTS], []);
  const dark = tone === "dark";

  return (
    <div
      className={`overflow-hidden border-b ${dark ? "border-white/10 bg-[#080C14]" : "border-border bg-card"}`}
      aria-label="Cours CFD en direct"
    >
      <div className="ticker-track py-2">
        {items.map((instrument, index) => {
          const price = prices[instrument.symbol];
          const positive = changes[instrument.symbol] >= 0;
          return (
            <span
              key={`${instrument.symbol}-${index}`}
              className="flex shrink-0 items-center gap-2 px-4 text-[11px]"
            >
              <span className={`font-semibold tracking-wide ${dark ? "text-white/75" : "text-ink/70"}`}>
                {instrument.symbol}
              </span>
              <span className={`tnum ${dark ? "text-white/45" : "text-ink/45"}`}>
                {formatPrice(mounted ? price : null, instrument.digits)}
              </span>
              <span className={`tnum font-semibold ${positive ? "text-up" : "text-down"}`}>
                {formatChange(changes[instrument.symbol], true)}
              </span>
              <span className={`h-3 w-px ${dark ? "bg-card/10" : "bg-border"}`} />
            </span>
          );
        })}
      </div>
    </div>
  );
}