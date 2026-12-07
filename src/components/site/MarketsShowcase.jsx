import { useState } from "react";
import { useLiveChanges, useLivePrices } from "@/hooks/useLivePrices";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { ASSET_CLASSES, INSTRUMENTS, formatPrice, formatChange } from "@/lib/instruments";
import { formatSpread } from "@/lib/pricing";

const COPY = {
  Forex: "Paires majeures, mineures et croisées dès 0.8 pip, levier 1:400.",
  Indices: "Indices cash de Wall Street à Francfort, financement overnight serré.",
  Metals: "Or, argent, platine et palladium au comptant, presque 24h/24.",
  Energies: "WTI, Brent et gaz naturel, sans échéance sur les contrats cash.",
  Crypto: "CFD Bitcoin, Ether, Solana et XRP, 24h/24 et 7j/7, marge de 10 %.",
};

export default function MarketsShowcase() {
  const changes = useLiveChanges();
  const prices = useLivePrices(INSTRUMENTS.map((inst) => inst.symbol));
  const [active, setActive] = useState("Forex");
  const rows = INSTRUMENTS.filter((instrument) => instrument.assetClass === active);
  const counts = ASSET_CLASSES.reduce((acc, name) => {
    acc[name] = INSTRUMENTS.filter((instrument) => instrument.assetClass === name).length;
    return acc;
  }, {});

  return (
    <section className="border-b border-border bg-card py-14 lg:py-20">
      <div className="mx-auto max-w-[1240px] px-5 lg:px-8">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brand">Ce que vous pouvez trader</p>
            <h2 className="mt-2.5 max-w-[560px] font-display text-[30px] font-extrabold leading-tight tracking-[-0.025em] text-ink sm:text-[38px]">
              Cinq classes d'actifs, un seul compte de marge.
            </h2>
          </div>
          <p className="max-w-[380px] text-[13px] leading-relaxed text-ink/55">
            {INSTRUMENTS.length} instruments, netted margin and one-click hedging from the same balance.
          </p>
        </div>

        <div className="mt-7 flex flex-wrap gap-1.5">
          {ASSET_CLASSES.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => setActive(name)}
              className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[12px] font-semibold transition-colors ${
                active === name
                  ? "border-brand bg-brand text-white"
                  : "border-border bg-card text-ink/60 hover:border-brand/40 hover:text-ink"
              }`}
            >
              {name}
              <span className={`text-[10px] font-bold ${active === name ? "text-white/60" : "text-ink/30"}`}>
                {counts[name]}
              </span>
            </button>
          ))}
        </div>

        <p className="mt-3 text-[12.5px] text-ink/50">{COPY[active]}</p>

        <div className="mt-5 overflow-hidden rounded-xl border border-border">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="bg-secondary/60 text-[9.5px] uppercase tracking-[0.14em] text-ink/45">
                <th className="px-4 py-2.5 font-semibold">Instrument</th>
                <th className="px-4 py-2.5 font-semibold">Prix</th>
                <th className="hidden px-4 py-2.5 font-semibold sm:table-cell">Spread dès</th>
                <th className="hidden px-4 py-2.5 font-semibold md:table-cell">Marge</th>
                <th className="px-4 py-2.5 font-semibold">Day</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {rows.map((instrument) => {
                const positive = changes[instrument.symbol] >= 0;
                return (
                  <tr key={instrument.symbol} className="border-t border-border text-[12.5px] text-ink/75 hover:bg-cream">
                    <td className="px-4 py-2.5">
                      <span className="font-semibold text-ink">{instrument.symbol}</span>
                      <span className="ml-2 hidden text-[11px] text-ink/40 sm:inline">{instrument.name}</span>
                    </td>
                    <td className="tnum px-4 py-2.5">{formatPrice(prices[instrument.symbol], instrument.digits)}</td>
                    <td className="tnum hidden px-4 py-2.5 sm:table-cell">{formatSpread(instrument.symbol, "elite", prices[instrument.symbol])}</td>
                    <td className="tnum hidden px-4 py-2.5 md:table-cell">{(instrument.marginRate * 100).toLocaleString("en-US", { maximumFractionDigits: 2 })} %</td>
                    <td className={`tnum px-4 py-2.5 font-semibold ${positive ? "text-up" : "text-down"}`}>
                      {formatChange(changes[instrument.symbol])}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Link
                        to="/terminal"
                        search={{ symbol: instrument.symbol }}
                        className="text-[10px] font-bold uppercase tracking-[0.1em] text-brand hover:underline"
                      >
                        Trader
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-ink/40">Cotations en direct · spreads variables selon les conditions de marché.</p>
          <Link to="/markets" className="inline-flex items-center gap-1 text-[12px] font-semibold text-brand hover:underline">
            Full instrument list <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </section>
  );
}