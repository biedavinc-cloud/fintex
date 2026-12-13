import { t } from "@/i18n/core";
import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import SiteHeader from "@/components/site/SiteHeader";
import SiteFooter from "@/components/site/SiteFooter";
import { ASSET_CLASSES, INSTRUMENTS, formatPrice, formatChange } from "@/lib/instruments";
import { useLiveChanges, useLivePrices } from "@/hooks/useLivePrices";
import { formatSpread } from "@/lib/pricing";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/_site/markets")({
  head: () => seo({ title: "Marchés · Fintex Capital", description: "62 CFD en direct : Forex majeurs et croisés, indices, or et métaux, pétrole et gaz, crypto et actions US. Spreads et marges par instrument.", path: "/markets" }),
  component: MarketsPage,
});

const ALL = INSTRUMENTS.map((inst) => inst.symbol);

function MarketsPage() {
  const [active, setActive] = useState("Tout");
  const prices = useLivePrices(ALL);
  const changes = useLiveChanges();
  const classes = ["Tout", ...ASSET_CLASSES];
  const rows = active === "Tout" ? INSTRUMENTS : INSTRUMENTS.filter((inst) => inst.assetClass === active);

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main>
        <section className="border-b border-border bg-gradient-to-b from-[#eaf2fb] to-white">
          <div className="mx-auto max-w-[1240px] px-5 py-12 lg:px-8 lg:py-16">
            <p className="text-[11px] text-ink/40">Accueil / Marchés</p>
            <h1 className="mt-4 font-display text-[38px] font-extrabold leading-tight tracking-[-0.03em] text-ink sm:text-[50px]">
              Marchés.
            </h1>
            <p className="mt-3 max-w-[560px] text-[14px] leading-relaxed text-ink/55">
              Six classes d'actifs, 62 CFD, un seul accès. Cotations en direct : ouvrez le terminal pour trader n'importe quel symbole.
            </p>
          </div>
        </section>

        <section className="bg-white py-10 lg:py-14">
          <div className="mx-auto max-w-[1240px] px-5 lg:px-8">
            <div className="flex flex-wrap gap-2">
              {classes.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => setActive(name)}
                  className={`rounded-full border px-4 py-2 text-[12.5px] font-semibold transition-colors ${
                    active === name
                      ? "border-ink bg-ink text-white"
                      : "border-ink/15 bg-white text-ink/60 hover:border-ink/30 hover:text-ink"
                  }`}
                >
                  {name}
                </button>
              ))}
            </div>

            <div className="mt-6 overflow-hidden rounded-2xl border border-border">
              <div className="hidden grid-cols-[1.4fr_0.9fr_0.7fr_0.7fr_0.7fr_auto] gap-3 border-b border-border bg-secondary/60 px-5 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink/40 md:grid">
                <span>Instrument</span>
                <span className="text-right">Prix</span>
                <span className="text-right">Variation</span>
                <span className="text-right">Spread</span>
                <span className="text-right">Marge</span>
                <span />
              </div>

              {rows.map((inst) => {
                const price = prices[inst.symbol];
                const positive = changes[inst.symbol] >= 0;
                return (
                  <div
                    key={inst.symbol}
                    className="grid grid-cols-2 items-center gap-3 border-b border-border/70 px-5 py-3.5 last:border-0 md:grid-cols-[1.4fr_0.9fr_0.7fr_0.7fr_0.7fr_auto]"
                  >
                    <div className="col-span-2 md:col-span-1">
                      <p className="font-display text-[13.5px] font-bold text-ink">{inst.symbol}</p>
                      <p className="text-[11px] text-ink/45">
                        {inst.name} · {inst.assetClass}
                      </p>
                    </div>
                    <p className="tnum text-right text-[13px] font-semibold text-ink">
                      {formatPrice(price, inst.digits)}
                    </p>
                    <p className={`tnum text-right text-[12px] font-semibold ${positive ? "text-up" : "text-down"}`}>
                      {formatChange(changes[inst.symbol])}
                    </p>
                    <p className="tnum hidden text-right text-[12px] text-ink/60 md:block">
                      {formatSpread(inst.symbol, "prime", prices?.[inst.symbol])}
                    </p>
                    <p className="tnum hidden text-right text-[12px] text-ink/60 md:block">
                      {`${Number((inst.marginRate * 100).toFixed(2))} %`}
                    </p>
                    <Link
                      to="/terminal"
                      search={{ symbol: inst.symbol }}
                      className="justify-self-end rounded-full border border-ink/15 px-3 py-1.5 text-[11px] font-semibold text-ink transition-colors hover:border-brand hover:bg-brand hover:text-white"
                    >
                      Trader <ArrowUpRight className="ml-0.5 inline h-3 w-3" />
                    </Link>
                  </div>
                );
              })}
            </div>

            <p className="mt-4 text-[11px] leading-relaxed text-ink/40">
              Cotations mises à jour en continu. Les spreads sont variables et peuvent s'élargir lors des annonces et du rollover. Tous les instruments sont des CFD, sans livraison physique.
            </p>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}