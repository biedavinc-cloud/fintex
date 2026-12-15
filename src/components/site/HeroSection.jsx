import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { useLivePrices } from "@/hooks/useLivePrices";
import { getInstrument } from "@/lib/instruments";
import { bidAsk, spreadPips } from "@/lib/pricing";
import { MIN_DEPOSIT } from "@/lib/psp";
import HeroMockup from "@/components/site/HeroMockup";

const STATS = [
  { label: "Spreads dès", value: `${spreadPips("EUR/USD", "elite")} pip` },
  { label: "Effet de levier", value: "1:400" },
  { label: "Dépôt minimum", value: `$${MIN_DEPOSIT}` },
];

export default function HeroSection() {
  const prices = useLivePrices(["XAU/USD", "EUR/USD", "BTC/USD"], { freshOnly: true });
  // The mockup shows gold when its market is quoted, otherwise Bitcoin (quoted around the clock).
  // The hero trades a market that is live right now: gold when its feed is live, else EUR/USD, else Bitcoin.
  const heroSymbol = prices["XAU/USD"] ? "XAU/USD" : prices["EUR/USD"] ? "EUR/USD" : "BTC/USD";
  const heroInstrument = getInstrument(heroSymbol);
  const quote = bidAsk(heroSymbol, prices[heroSymbol], "prime");

  return (
    <section className="relative overflow-hidden bg-[#F4F7FB] dark:bg-ui-bg">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_110%_at_12%_0%,#FFFFFF_0%,#F3F6FB_45%,#E7EDF6_100%)] dark:bg-[radial-gradient(120%_110%_at_12%_0%,#12203A_0%,#0A1220_42%,#050A12_100%)]" />
      {/* Glows: CSS animations on opacity/transform only, run by the compositor, not by JavaScript. */}
      <div
        aria-hidden="true"
        className="fx-glow-a pointer-events-none absolute -left-40 top-1/4 h-[420px] w-[420px] rounded-full bg-[#C1121F]/12 blur-[130px] dark:bg-[#7F1020]/35"
      />
      <div
        aria-hidden="true"
        className="fx-glow-b pointer-events-none absolute right-0 top-0 h-[380px] w-[540px] rounded-full bg-[#0EA5E9]/12 blur-[120px]"
      />
      <div className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:radial-gradient(#64748B_1px,transparent_1px)] [background-size:24px_24px] dark:opacity-[0.05] dark:[background-image:radial-gradient(#7EA6FF_1px,transparent_1px)]" />

      <div className="relative mx-auto grid max-w-[1240px] items-center gap-14 px-5 pb-16 pt-14 lg:grid-cols-[0.84fr_1.16fr] lg:gap-6 lg:px-8 lg:pb-24 lg:pt-20">
        <div className="max-w-[478px]">
          <span
            className="inline-flex items-center gap-2 rounded-full border border-border bg-white/70 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#475569] dark:border-white/10 dark:bg-white/[0.04] dark:text-[#9FB3D1]"
          >
            <span className="fx-live-dot h-1.5 w-1.5 rounded-full bg-[#E5484D]" />
            Cotations CFD en direct
          </span>

          <h1
            className="mt-4 font-display text-[36px] font-bold leading-[1.04] tracking-[-0.03em] text-ink sm:text-[46px] dark:text-white lg:text-[50px]"
          >
            Lisez le marché, tradez l'instant
          </h1>

          <p className="mt-5 max-w-[430px] text-[13.5px] leading-[1.75] text-[#475569] sm:text-[14.5px] dark:text-[#A7B3C6]">
            Forex, indices, métaux, énergies et crypto sur un seul compte : graphiques interactifs, cotations en
            direct et exécution au prix du marché.
          </p>

          <p className="mt-6 font-display text-[16px] font-semibold tracking-[-0.01em] text-[#E5484D] sm:text-[18px]">
            Graphiques <span className="px-1 text-ink/15 dark:text-white/15">|</span> Indicateurs <span className="px-1 text-ink/15 dark:text-white/15">|</span>{" "}
            Niveaux de prix
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <div className="transition-transform duration-200 hover:-translate-y-0.5 active:translate-y-0">
              <Link
                to="/terminal"
                search={{ symbol: heroSymbol }}
                className="group inline-flex items-center gap-1.5 rounded-[3px] bg-cta px-6 py-3 text-[12.5px] font-bold text-cta-foreground shadow-[0_16px_40px_-18px_rgba(193,18,31,0.9)] transition-colors hover:bg-cta/90"
              >
                Trader {heroSymbol}
                <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </Link>
            </div>
            <div className="transition-transform duration-200 hover:-translate-y-0.5 active:translate-y-0">
              <Link
                to="/register"
                className="inline-flex items-center rounded-[3px] border border-ink/15 px-5 py-3 text-[12.5px] font-semibold text-ink/80 transition-colors hover:border-ink/30 hover:text-ink dark:border-white/15 dark:text-white/80 dark:hover:border-white/30 dark:hover:text-white"
              >
                Ouvrir un compte
              </Link>
            </div>
            <div className="transition-transform duration-200 hover:-translate-y-0.5 active:translate-y-0">
              <a
                href="/register?returnTo=%2Fcompte-demo"
                className="inline-flex items-center rounded-[3px] px-3 py-3 text-[12.5px] font-semibold text-ink/70 underline-offset-4 transition-colors hover:text-ink hover:underline dark:text-white/70 dark:hover:text-white"
              >
                Compte démo gratuit · $10,000
              </a>
            </div>
          </div>

          <dl className="mt-9 flex flex-wrap gap-x-8 gap-y-3 border-t border-ink/10 pt-5 dark:border-white/10">
            {STATS.map((stat) => (
              <div key={stat.label}>
                <dt className="text-[9.5px] uppercase tracking-[0.14em] text-ink/45 dark:text-white/35">{stat.label}</dt>
                <dd className="tnum mt-0.5 font-display text-[15px] font-bold text-ink dark:text-white">{stat.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="fx-rise relative lg:translate-x-[5%]">
          <div className="fx-float">
            <HeroMockup bid={quote.bid} ask={quote.ask} digits={heroInstrument.digits} symbol={heroSymbol} />
          </div>
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-b from-transparent to-ui-bg" />
    </section>
  );
}