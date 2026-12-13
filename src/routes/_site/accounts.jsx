import { t } from "@/i18n/core";
import { createFileRoute } from "@tanstack/react-router";
import SiteHeader from "@/components/site/SiteHeader";
import SiteFooter from "@/components/site/SiteFooter";
import AccountTiers from "@/components/site/AccountTiers";
import StepsSection from "@/components/site/StepsSection";
import CtaBand from "@/components/site/CtaBand";
import { LEVERAGE_LABEL, TIERS as TIER_DEFS, eurusdSpread } from "@/lib/tiers";
import { commissionLabel } from "@/lib/pricing";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/_site/accounts")({
  head: () => seo({ title: "Types de compte · Fintex Capital", description: "Prime, Pro et Elite : spreads dès 0,1 pip, commission, levier jusqu'à 1:400 et dépôt minimum de $200. Comparez les comptes Fintex Capital.", path: "/accounts" }),
  component: AccountsPage,
});

// From the shared tier definitions (lib/tiers.js) and the desk pricing (lib/pricing.js).
const byTier = (fn) => Object.fromEntries(TIER_DEFS.map((tier) => [tier.key, fn(tier)]));
const comparison = () => [
  { label: "Dépôt minimum", ...byTier((tier) => `$${tier.minDeposit.toLocaleString("en-US")}`) },
  { label: "Spread EUR/USD dès", ...byTier((tier) => `${eurusdSpread(tier.key)} pip`) },
  { label: "Commission", ...byTier((tier) => commissionLabel(tier.key)) },
  { label: "Levier maximum", ...byTier(() => LEVERAGE_LABEL) },
  { label: "Cotations en direct", prime: "Incluses", pro: "Incluses", elite: "Incluses" },
  { label: "Support", prime: "E-mail et tickets", pro: "Desk prioritaire", elite: "Gestionnaire dédié" },
];

function AccountsPage() {
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main>
        <section className="border-b border-border bg-gradient-to-b from-[#eaf2fb] to-white">
          <div className="mx-auto max-w-[1240px] px-5 py-12 lg:px-8 lg:py-16">
            <p className="text-[11px] text-ink/40">Accueil / Comptes</p>
            <h1 className="mt-4 max-w-[720px] font-display text-[38px] font-extrabold leading-tight tracking-[-0.03em] text-ink sm:text-[50px]">
              Un compte pour chaque étape de votre parcours.
            </h1>
            <p className="mt-4 max-w-[600px] text-[14px] leading-relaxed text-ink/55">
              Prime pour un premier compte réel, Pro pour les traders actifs, Elite pour les gros volumes. Mêmes marchés, même exécution : le niveau fixe vos spreads et votre service.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              {["Dès $200", "Levier jusqu'à 1:400", "Fonds ségrégués", "Aucuns frais de dépôt"].map((item) => (
                <span key={item} className="rounded-full border border-ink/10 bg-white px-3 py-1.5 text-[11.5px] text-ink/60">
                  {item}
                </span>
              ))}
            </div>
          </div>
        </section>

        <AccountTiers />

        <section className="border-t border-border bg-cream py-14 lg:py-20">
          <div className="mx-auto max-w-[1240px] px-5 lg:px-8">
            <p className="eyebrow">Côte à côte</p>
            <h2 className="mt-3 font-display text-[28px] font-extrabold tracking-[-0.025em] text-ink sm:text-[34px]">
              Comparez les niveaux.
            </h2>

            <div className="mt-6 overflow-x-auto rounded-2xl border border-ink/10 bg-white">
              <table className="w-full min-w-[620px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-ink/10 bg-secondary/50">
                    <th className="px-5 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink/40">Critère</th>
                    <th className="px-5 py-3 text-[11px] font-bold text-ink">Prime</th>
                    <th className="px-5 py-3 text-[11px] font-bold text-ink">Pro</th>
                    <th className="px-5 py-3 text-[11px] font-bold text-ink">Elite</th>
                  </tr>
                </thead>
                <tbody>
                  {comparison().map((row) => (
                    <tr key={row.label} className="border-b border-ink/[0.06] last:border-0">
                      <td className="px-5 py-3 text-[12.5px] text-ink/60">{row.label}</td>
                      <td className="px-5 py-3 text-[12.5px] font-medium text-ink">{row.prime}</td>
                      <td className="px-5 py-3 text-[12.5px] font-medium text-ink">{row.pro}</td>
                      <td className="px-5 py-3 text-[12.5px] font-medium text-ink">{row.elite}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <StepsSection />
        <CtaBand />
      </main>
      <SiteFooter />
    </div>
  );
}