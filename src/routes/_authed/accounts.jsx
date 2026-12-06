import { createFileRoute } from "@tanstack/react-router";
import SiteHeader from "@/components/site/SiteHeader";
import SiteFooter from "@/components/site/SiteFooter";
import AccountTiers from "@/components/site/AccountTiers";
import StepsSection from "@/components/site/StepsSection";
import CtaBand from "@/components/site/CtaBand";

export const Route = createFileRoute("/_authed/accounts")({
  head: () => ({ meta: [{ title: "Account types · Fintex Capital" }] }),
  component: AccountsPage,
});

const COMPARISON = [
  { label: "Minimum deposit", prime: "$100", pro: "$1,000", elite: "$10,000" },
  { label: "EURUSD spread from", prime: "1.2 pips", pro: "1.0 pips", elite: "0.8 pips" },
  { label: "Commission", prime: "Zero", pro: "Zero", elite: "Competitive" },
  { label: "Max leverage", prime: "1:400", pro: "1:400", elite: "1:200" },
  { label: "Demo account", prime: "30 days", pro: "Included", elite: "Included" },
  { label: "Charting toolkit", prime: "Standard", pro: "Advanced", elite: "Advanced + FIX" },
  { label: "Support", prime: "Email & phone", pro: "Priority desk", elite: "Relationship manager" },
  { label: "API access", prime: "—", pro: "Available", elite: "FIX / API" },
];

function AccountsPage() {
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main>
        <section className="border-b border-border bg-gradient-to-b from-[#eaf2fb] to-white">
          <div className="mx-auto max-w-[1240px] px-5 py-12 lg:px-8 lg:py-16">
            <p className="text-[11px] text-ink/40">Home / Accounts</p>
            <h1 className="mt-4 max-w-[720px] font-display text-[38px] font-extrabold leading-tight tracking-[-0.03em] text-ink sm:text-[50px]">
              An account for every stage of the journey.
            </h1>
            <p className="mt-4 max-w-[600px] text-[14px] leading-relaxed text-ink/55">
              Prime for a first live account, Pro for active retail traders, Elite for professional and institutional
              desks. Same markets, same execution — the tier sets your spreads, service and access.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              {["$100 minimum", "Up to 1:400 leverage", "Segregated funds", "Zero deposit fees"].map((item) => (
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
            <p className="eyebrow">Side by side</p>
            <h2 className="mt-3 font-display text-[28px] font-extrabold tracking-[-0.025em] text-ink sm:text-[34px]">
              Compare every tier.
            </h2>

            <div className="mt-6 overflow-x-auto rounded-2xl border border-ink/10 bg-white">
              <table className="w-full min-w-[620px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-ink/10 bg-secondary/50">
                    <th className="px-5 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink/40">Feature</th>
                    <th className="px-5 py-3 text-[11px] font-bold text-ink">Prime</th>
                    <th className="px-5 py-3 text-[11px] font-bold text-ink">Pro</th>
                    <th className="px-5 py-3 text-[11px] font-bold text-ink">Elite</th>
                  </tr>
                </thead>
                <tbody>
                  {COMPARISON.map((row) => (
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