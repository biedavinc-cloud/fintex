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
import FaqSection, { FAQS } from "@/components/site/FaqSection";
import { faqJsonLd, jsonLdScript, organizationJsonLd, seo } from "@/lib/seo";
import CtaBand from "@/components/site/CtaBand";
import HydrateOnVisible from "@/components/site/HydrateOnVisible";

export const Route = createFileRoute("/_site/")({
  head: () => ({
    ...seo({
      title: "Fintex Capital · Trading CFD multi-actifs en direct",
      description:
        "Courtier CFD régulé : Forex, indices, métaux, énergies, crypto et actions US depuis un seul compte. Compte démo de $10,000, dépôt dès $200, levier jusqu'à 1:400.",
      path: "/",
    }),
    scripts: [jsonLdScript(organizationJsonLd()), jsonLdScript(faqJsonLd(FAQS))],
  }),
  component: HomePage,
});

function HomePage() {
  return (
    <div className="min-h-screen bg-background">
      <TickerBar />
      <SiteHeader />
      <div className="border-b border-border bg-muted/60 text-ink dark:border-white/5 dark:bg-ui-bg dark:text-white">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-2 px-5 py-2.5 lg:px-8">
          <p className="text-[11px] font-medium text-ink/70 dark:text-white/70">
            Espace client Fintex · terminal CFD, dépôts, alertes et analyse de performance
          </p>
          <Link to="/terminal" className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink hover:text-[#059669] dark:text-white dark:hover:text-[#10B981]">
            Accéder au terminal →
          </Link>
        </div>
      </div>
      <main>
        <HeroSection />
        {/* Below the fold: full HTML from the server, components started only when the visitor gets near. */}
        <HydrateOnVisible>
          <LiveMarketsStrip />
        </HydrateOnVisible>
        <HydrateOnVisible>
          <TrustStrip />
        </HydrateOnVisible>
        <HydrateOnVisible>
          <SessionsSection />
        </HydrateOnVisible>
        <HydrateOnVisible>
          <StatsSection />
        </HydrateOnVisible>
        <HydrateOnVisible>
          <MarketsShowcase />
        </HydrateOnVisible>
        <HydrateOnVisible>
          <PlatformsSection />
        </HydrateOnVisible>
        <HydrateOnVisible>
          <AccountTiers />
        </HydrateOnVisible>
        <HydrateOnVisible>
          <FundingSection />
        </HydrateOnVisible>
        <HydrateOnVisible>
          <StepsSection />
        </HydrateOnVisible>
        <HydrateOnVisible>
          <SpreadTable />
        </HydrateOnVisible>
        <HydrateOnVisible>
          <FaqSection />
        </HydrateOnVisible>
        <HydrateOnVisible>
          <CtaBand />
        </HydrateOnVisible>
      </main>
      <HydrateOnVisible>
        <TickerBar tone="dark" />
        <SiteFooter />
      </HydrateOnVisible>
    </div>
  );
}