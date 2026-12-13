import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Globe, Monitor, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import ProChart from "@/components/terminal/ProChart";
import { useLivePrices } from "@/hooks/useLivePrices";
import { getInstrument } from "@/lib/instruments";
import { LEVERAGE_LABEL, eurusdSpread } from "@/lib/tiers";
import { commissionPerLot } from "@/lib/pricing";

// The platforms Fintex really offers: the web terminal and the same terminal installed as an app (PWA).
const SURFACES = [
  { icon: Globe, name: "Web Trader", tag: "Sans installation", detail: "Tous les types d'ordres dans le navigateur" },
  { icon: Smartphone, name: "App mobile (PWA)", tag: "iOS · Android", detail: "Plein écran, icône sur l'écran d'accueil" },
  { icon: Monitor, name: "App ordinateur (PWA)", tag: "Windows · macOS", detail: "Le terminal dans sa propre fenêtre" },
];

const SYMBOLS = ["XAU/USD", "EUR/USD", "BTC/USD"];

export default function PlatformsSection() {
  const prices = useLivePrices(SYMBOLS);
  const [symbol, setSymbol] = useState("BTC/USD");
  const instrument = getInstrument(symbol);

  return (
    <section id="platforms" className="dark bg-navy py-14 text-white lg:py-20">
      <div className="mx-auto max-w-[1240px] px-5 lg:px-8">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-white/40">Tradez partout</p>
            <h2 className="mt-2.5 max-w-[520px] font-display text-[30px] font-extrabold leading-tight tracking-[-0.025em] sm:text-[38px]">
              Le même graphique, sur tous vos écrans.
            </h2>
          </div>
          <p className="max-w-[400px] text-[13px] leading-relaxed text-white/50">
            Un seul accès, un seul solde, les mêmes ordres : sur le web, sur mobile et sur ordinateur.
          </p>
        </div>

        <div className="mt-8 grid gap-4 lg:grid-cols-[0.82fr_1.18fr]">
          <div className="flex min-w-0 flex-col gap-2.5">
            {SURFACES.map((surface) => (
              <div
                key={surface.name}
                className="group flex items-center gap-3 rounded-xl border border-white/10 bg-card/[0.03] px-4 py-3 transition-colors hover:border-emerald-400/30 hover:bg-card/[0.06]"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-card/5">
                  <surface.icon className="h-4 w-4 text-emerald-400" />
                </span>
                <div className="min-w-0">
                  <p className="text-[13.5px] font-semibold">{surface.name}</p>
                  <p className="truncate text-[11px] text-white/45">{surface.detail}</p>
                </div>
                <span className="ml-auto shrink-0 rounded-full bg-card/5 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-white/45">
                  {surface.tag}
                </span>
              </div>
            ))}

            <div className="mt-1 grid grid-cols-2 gap-2">
              {[
                [`${eurusdSpread("elite").toFixed(1)} pip`, "Spread dès"],
                [LEVERAGE_LABEL, "Levier max"],
                ["24/7", "CFD crypto"],
                [commissionPerLot("prime") > 0 ? `$${commissionPerLot("prime").toFixed(2)}` : "$0", "Commission"],
              ].map(([value, label]) => (
                <div key={label} className="rounded-lg border border-white/10 bg-card/[0.02] px-3 py-2">
                  <p className="tnum text-[15px] font-semibold text-white">{value}</p>
                  <p className="text-[9.5px] uppercase tracking-[0.1em] text-white/35">{label}</p>
                </div>
              ))}
            </div>

            <Button asChild className="mt-1 h-10 w-full rounded-lg bg-card text-[12.5px] font-semibold text-ink hover:bg-card/90">
              <Link to="/terminal">
                Ouvrir le terminal
                <ArrowUpRight className="ml-1.5 h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>

          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/45">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                Graphique en direct · bid/ask
              </span>
              <div className="flex gap-1">
                {SYMBOLS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setSymbol(item)}
                    className={`rounded px-2 py-1 text-[10px] font-semibold transition-colors ${
                      symbol === item ? "bg-card text-ink" : "bg-card/5 text-white/45 hover:text-white/80"
                    }`}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
            <ProChart instrument={instrument} height="clamp(360px, 54vh, 540px)" forceTheme="dark" />
          </div>
        </div>
      </div>
    </section>
  );
}