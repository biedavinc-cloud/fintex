import { t } from "@/i18n/core";
import { createFileRoute } from "@tanstack/react-router";
import SiteHeader from "@/components/site/SiteHeader";
import SiteFooter from "@/components/site/SiteFooter";
import PlatformsSection from "@/components/site/PlatformsSection";
import CtaBand from "@/components/site/CtaBand";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/_site/platforms")({
  head: () => seo({ title: "Plateformes · Fintex Capital", description: "Le terminal Fintex sur navigateur, mobile et ordinateur : graphiques avancés, ordres en un clic, analyste IA et compte démo.", path: "/platforms" }),
  component: PlatformsPage,
});

const COMPARISON = [
  { label: "Trading multi-actifs", mt5: "●", web: "●", app: "●" },
  { label: "Cotations et graphiques en direct", mt5: "●", web: "●", app: "●" },
  { label: "Ordres limite, stop, SL et TP", mt5: "●", web: "●", app: "●" },
  { label: "Sans installation", mt5: "●", web: "○", app: "○" },
  { label: "Plein écran, icône sur l'écran d'accueil", mt5: "○", web: "●", app: "●" },
  { label: "Dépôts, retraits et KYC", mt5: "●", web: "●", app: "●" },
  { label: "Disponible", mt5: "●", web: "●", app: "●" },
];

function PlatformsPage() {
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main>
        <section className="border-b border-border bg-gradient-to-b from-[#eaf2fb] to-white">
          <div className="mx-auto max-w-[1240px] px-5 py-12 lg:px-8 lg:py-16">
            <p className="text-[11px] text-ink/40">Accueil / Plateformes</p>
            <h1 className="mt-4 font-display text-[38px] font-extrabold leading-tight tracking-[-0.03em] text-ink sm:text-[52px]">
              Tradez partout.
            </h1>
            <p className="mt-4 max-w-[620px] text-[14px] leading-relaxed text-ink/55">
              Le terminal Fintex dans votre navigateur, et la même application installée sur iPhone, Android ou ordinateur. Mêmes ordres, mêmes cotations, même compte : choisissez l'écran du moment.
            </p>
          </div>
        </section>

        <PlatformsSection />

        <section className="bg-white py-14 lg:py-20">
          <div className="mx-auto max-w-[1240px] px-5 lg:px-8">
            <p className="eyebrow">Choisissez votre écran</p>
            <h2 className="mt-3 font-display text-[28px] font-extrabold tracking-[-0.025em] text-ink sm:text-[34px]">
              Trois écrans. Un seul compte.
            </h2>
            <p className="mt-3 max-w-[560px] text-[13.5px] leading-relaxed text-ink/55">
              Quel que soit l'écran, vos positions, vos ordres et vos instruments sont les mêmes. Passez de l'un à l'autre à tout moment.
            </p>

            <div className="mt-6 overflow-x-auto rounded-2xl border border-border">
              <table className="w-full min-w-[560px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-border bg-secondary/50">
                    <th className="px-5 py-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink/40">Fonction</th>
                    <th className="px-5 py-3 text-[11px] font-bold text-ink">Navigateur</th>
                    <th className="px-5 py-3 text-[11px] font-bold text-ink">App mobile (PWA)</th>
                    <th className="px-5 py-3 text-[11px] font-bold text-ink">App ordinateur (PWA)</th>
                  </tr>
                </thead>
                <tbody>
                  {COMPARISON.map((row) => (
                    <tr key={row.label} className="border-b border-border/60 last:border-0">
                      <td className="px-5 py-3 text-[12.5px] text-ink/60">{row.label}</td>
                      <td className="px-5 py-3 text-[13px] text-ink">{row.mt5}</td>
                      <td className="px-5 py-3 text-[13px] text-ink">{row.web}</td>
                      <td className="px-5 py-3 text-[13px] text-ink">{row.app}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-[11px] text-ink/40">
              ● Disponible · ○ Non applicable · Pour installer l'application : menu du navigateur › « Installer l'application » ou « Sur l'écran d'accueil ».
            </p>
          </div>
        </section>

        <CtaBand />
      </main>
      <SiteFooter />
    </div>
  );
}