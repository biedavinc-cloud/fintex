import { useEffect, useMemo, useState } from "react";
import { useLiveChanges, useLivePrices } from "@/hooks/useLivePrices";
import { INSTRUMENTS, formatPrice, formatChange } from "@/lib/instruments";

const SYMBOLS = INSTRUMENTS.map((instrument) => instrument.symbol);

export default function TickerBar({ tone = "dark" }) {
  const prices = useLivePrices(SYMBOLS, { freshOnly: true });
  const changes = useLiveChanges();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Only instruments that currently have a quote scroll by (no rows of dashes for feeds not yet available).
  const quoted = mounted ? INSTRUMENTS.filter((instrument) => prices[instrument.symbol] != null) : INSTRUMENTS;
  const list = quoted.length ? quoted : INSTRUMENTS;
  const key = list.map((instrument) => instrument.symbol).join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const items = useMemo(() => [...list, ...list], [key]);
  const dark = tone === "dark";

  return (
    <div
      className={`overflow-hidden border-b ${dark ? "dark border-white/10 bg-ui-bg" : "border-border bg-card"}`}
      aria-label="Cours CFD en direct"
    >
      {/* Constant reading speed (~40 px/s) whatever the number of instruments. */}
      <div className="ticker-track py-2" style={{ animationDuration: `${Math.max(40, list.length * 3.6)}s` }}>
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