import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useLiveChanges, useLivePrices } from "@/hooks/useLivePrices";
import { formatPrice, getInstrument, formatChange } from "@/lib/instruments";

const ROWS = ["EUR/USD", "GBP/USD", "AUD/USD", "XAU/USD", "US500.c", "USOIL.c", "BTC/USD", "ETH/USD"];

export default function LiveMarketsStrip() {
  const prices = useLivePrices(ROWS, { freshOnly: true });
  const changes = useLiveChanges();
  const [clock, setClock] = useState("--:--:--");
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // Once prices are in, only instruments with a live quote are listed.
  const visible = mounted && ROWS.some((symbol) => prices[symbol] != null) ? ROWS.filter((symbol) => prices[symbol] != null) : ROWS;

  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Dubai", hour12: false }));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <section className="border-b border-border bg-card">
      <div className="mx-auto flex max-w-[1240px] items-center gap-4 overflow-x-auto px-5 py-3 lg:px-8">
        <div className="flex shrink-0 items-center gap-2">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-up" />
          <span className="text-[9.5px] font-semibold uppercase tracking-[0.18em] text-ink/45">Live</span>
          <span className="tnum hidden text-[10px] text-ink/30 sm:inline">{clock} GST</span>
        </div>

        <div className="flex flex-1 items-center gap-0 overflow-x-auto">
          {visible.map((symbol) => {
            const inst = getInstrument(symbol);
            const price = prices[symbol];
            const positive = changes[inst.symbol] >= 0;
            return (
              <div key={symbol} className="flex shrink-0 items-center gap-2 border-l border-border px-3 first:border-0">
                <span className="text-[10.5px] font-semibold text-ink/60">{symbol}</span>
                <span className="tnum text-[11.5px] text-ink">{formatPrice(price, inst.digits)}</span>
                <span className={`tnum text-[10px] font-semibold ${positive ? "text-up" : "text-down"}`}>
                  {formatChange(changes[inst.symbol])}
                </span>
              </div>
            );
          })}
        </div>

        <Link
          to="/markets"
          className="hidden shrink-0 items-center gap-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-brand hover:underline md:flex"
        >
          Tous les marchés <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
    </section>
  );
}