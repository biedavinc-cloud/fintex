import { t } from "@/i18n/core";
import { createFileRoute, Link } from "@tanstack/react-router";
import SiteHeader from "@/components/site/SiteHeader";
import TickerBar from "@/components/site/TickerBar";
import SiteFooter from "@/components/site/SiteFooter";
import HeroSection from "@/components/site/HeroSection";
import LiveMarketsStrip from "@/components/site/LiveMarketsStrip";
import TrustStrip from "@/components/site/TrustStrip";
import SessionsSection from "@/components/site/SessionsSection";
import StatsSection from "@/components/site/StatsSection";
import MarketsShowcase from "@/components/site/MarketsShowcase";
import PlatformsSection from "@/components/site/PlatformsSection";
import AccountTiers from "@/components/site/AccountTiers";
import FundingSection from "@/components/site/FundingSection";
import StepsSection from "@/components/site/StepsSection";
import SpreadTable from "@/components/site/SpreadTable";
import FaqSection from "@/components/site/FaqSection";
import CtaBand from "@/components/site/CtaBand";

export const Route = createFileRoute("/_site/")({
  head: () => ({
    meta: [
      { title: t("Fintex Capital · Trading CFD multi-actifs en direct") },
      {
        name: "description",
        content:
          "Tradez Forex, indices, métaux, énergies et crypto CFD en direct depuis un seul compte, sur le web et sur mobile.",
      },
    ],
  }),
  component: HomePage,
});

function HomePage() {
  return (
    <div className="min-h-screen bg-background">
      <TickerBar tone="dark" />
      <SiteHeader />
      <div className="border-b border-white/5 bg-[#060D18] text-white">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-2 px-5 py-2.5 lg:px-8">
          <p className="text-[11px] font-medium text-white/70">
            Espace client Fintex · terminal CFD, dépôts, alertes et analyse de performance
          </p>
          <Link to="/terminal" className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white hover:text-[#10B981]">
            Accéder au terminal →
          </Link>
        </div>
      </div>
      <main>
        <HeroSection />
        <LiveMarketsStrip />
        <TrustStrip />
        <SessionsSection />
        <StatsSection />
        <MarketsShowcase />
        <PlatformsSection />
        <AccountTiers />
        <FundingSection />
        <StepsSection />
        <SpreadTable />
        <FaqSection />
        <CtaBand />
      </main>
      <TickerBar tone="dark" />
      <SiteFooter />
    </div>
  );
}