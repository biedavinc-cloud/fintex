import { Link } from "@tanstack/react-router";
import { motion } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import { useLivePrices } from "@/hooks/useLivePrices";
import { getInstrument } from "@/lib/instruments";
import { bidAsk, spreadPips } from "@/lib/pricing";
import { MIN_DEPOSIT } from "@/lib/psp";
import HeroMockup from "@/components/site/HeroMockup";

const container = {
  hidden: {},
  show: { transition: { staggerChildren: 0.09, delayChildren: 0.05 } },
};

const item = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0, transition: { duration: 0.65, ease: [0.22, 1, 0.36, 1] } },
};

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
    <section className="dark relative overflow-hidden bg-ui-bg">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_110%_at_12%_0%,#12203A_0%,#0A1220_42%,#050A12_100%)]" />
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute -left-40 top-1/4 h-[420px] w-[420px] rounded-full bg-[#7F1020]/35 blur-[130px]"
        animate={{ opacity: [0.45, 0.85, 0.45], scale: [1, 1.08, 1] }}
        transition={{ duration: 9, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute right-0 top-0 h-[380px] w-[540px] rounded-full bg-[#0EA5E9]/12 blur-[120px]"
        animate={{ opacity: [0.7, 1, 0.7] }}
        transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
      />
      <div className="pointer-events-none absolute inset-0 opacity-[0.05] [background-image:radial-gradient(#7EA6FF_1px,transparent_1px)] [background-size:24px_24px]" />

      <div className="relative mx-auto grid max-w-[1240px] items-center gap-14 px-5 pb-16 pt-14 lg:grid-cols-[0.84fr_1.16fr] lg:gap-6 lg:px-8 lg:pb-24 lg:pt-20">
        <motion.div variants={container} initial="hidden" animate="show" className="max-w-[478px]">
          <motion.span
            variants={item}
            className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#9FB3D1]"
          >
            <motion.span
              className="h-1.5 w-1.5 rounded-full bg-[#E5484D]"
              animate={{ opacity: [1, 0.25, 1], scale: [1, 1.5, 1] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
            />
            Cotations CFD en direct
          </motion.span>

          <motion.h1
            variants={item}
            className="mt-4 font-display text-[36px] font-bold leading-[1.04] tracking-[-0.03em] text-white sm:text-[46px] lg:text-[50px]"
          >
            Lisez le marché, tradez l'instant
          </motion.h1>

          <motion.p variants={item} className="mt-5 max-w-[430px] text-[13.5px] leading-[1.75] text-[#A7B3C6] sm:text-[14.5px]">
            Forex, indices, métaux, énergies et crypto sur un seul compte : graphiques interactifs, cotations en
            direct et exécution au prix du marché.
          </motion.p>

          <motion.p variants={item} className="mt-6 font-display text-[16px] font-semibold tracking-[-0.01em] text-[#E5484D] sm:text-[18px]">
            Graphiques <span className="px-1 text-white/15">|</span> Indicateurs <span className="px-1 text-white/15">|</span>{" "}
            Niveaux de prix
          </motion.p>

          <motion.div variants={item} className="mt-7 flex flex-wrap items-center gap-3">
            <motion.div whileHover={{ y: -2 }} whileTap={{ y: 0 }} transition={{ type: "spring", stiffness: 380, damping: 22 }}>
              <Link
                to="/terminal"
                search={{ symbol: heroSymbol }}
                className="group inline-flex items-center gap-1.5 rounded-[3px] bg-cta px-6 py-3 text-[12.5px] font-bold text-cta-foreground shadow-[0_16px_40px_-18px_rgba(193,18,31,0.9)] transition-colors hover:bg-cta/90"
              >
                Trader {heroSymbol}
                <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </Link>
            </motion.div>
            <motion.div whileHover={{ y: -2 }} whileTap={{ y: 0 }} transition={{ type: "spring", stiffness: 380, damping: 22 }}>
              <Link
                to="/register"
                className="inline-flex items-center rounded-[3px] border border-white/15 px-5 py-3 text-[12.5px] font-semibold text-white/80 transition-colors hover:border-white/30 hover:text-white"
              >
                Ouvrir un compte
              </Link>
            </motion.div>
            <motion.div whileHover={{ y: -2 }} whileTap={{ y: 0 }} transition={{ type: "spring", stiffness: 380, damping: 22 }}>
              <a
                href="/register?returnTo=%2Fcompte-demo"
                className="inline-flex items-center rounded-[3px] px-3 py-3 text-[12.5px] font-semibold text-white/70 underline-offset-4 transition-colors hover:text-white hover:underline"
              >
                Compte démo gratuit · $10,000
              </a>
            </motion.div>
          </motion.div>

          <motion.dl variants={item} className="mt-9 flex flex-wrap gap-x-8 gap-y-3 border-t border-white/10 pt-5">
            {STATS.map((stat) => (
              <div key={stat.label}>
                <dt className="text-[9.5px] uppercase tracking-[0.14em] text-white/35">{stat.label}</dt>
                <dd className="tnum mt-0.5 font-display text-[15px] font-bold text-white">{stat.value}</dd>
              </div>
            ))}
          </motion.dl>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 28, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          className="relative lg:translate-x-[5%]"
        >
          <motion.div
            animate={{ y: [0, -11, 0] }}
            transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
          >
            <HeroMockup bid={quote.bid} ask={quote.ask} digits={heroInstrument.digits} symbol={heroSymbol} />
          </motion.div>
        </motion.div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-b from-transparent to-ui-bg" />
    </section>
  );
}