import { t } from "@/i18n/core";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpRight, BadgeCheck, Crown, Link2, ShieldCheck, Wallet } from "lucide-react";
import SiteHeader from "@/components/site/SiteHeader";
import SiteFooter from "@/components/site/SiteFooter";
import { getPartnerProgram } from "@/lib/partners-fns";
import { DEFAULT_CONFIG } from "@/lib/partners";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/_site/partenaires")({
  validateSearch: (search) => ({ master: typeof search.master === "string" ? search.master.slice(0, 16) : undefined }),
  loader: async () => {
    try {
      return await getPartnerProgram();
    } catch {
      return { levels: DEFAULT_CONFIG.levels, min_withdrawal: DEFAULT_CONFIG.min_withdrawal, min_deposit: DEFAULT_CONFIG.qualification.min_deposit, validation_days: DEFAULT_CONFIG.validation_days };
    }
  },
  head: () =>
    seo({
      title: "Programme partenaires IB & affiliés · Fintex Capital",
      description: "Devenez IB ou affilié Fintex Capital : commission CPA par trader qualifié, niveau mensuel de Starter à Master IB, portail en temps réel et paiements vérifiés.",
      path: "/partenaires",
    }),
  component: PartnersPage,
});

const STEPS = [
  { icon: Link2, title: "Partagez votre lien", text: "Un lien et un code uniques, suivis dès le premier clic pendant 30 jours." },
  { icon: BadgeCheck, title: "Votre client se qualifie", text: "KYC validé, dépôt réel confirmé et premier trade réel : il devient un trader qualifié." },
  { icon: Crown, title: "Votre niveau monte", text: "Plus vous qualifiez de traders dans le mois, plus le tarif de tout le mois augmente." },
  { icon: Wallet, title: "Vous êtes payé", text: "Relevé mensuel, rapprochement, puis retrait vers votre compte bénéficiaire vérifié." },
];

function PartnersPage() {
  const program = Route.useLoaderData();
  const { master } = Route.useSearch();
  const levels = program.levels;
  const search = master ? { master: master.toUpperCase() } : {};
  const example = levels[1] ?? levels[0];
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main>
        <section className="border-b border-border bg-gradient-to-b from-[#eaf2fb] to-white">
          <div className="mx-auto max-w-[1240px] px-5 py-12 lg:px-8 lg:py-16">
            <p className="text-[11px] text-ink/40">Accueil / Partenaires</p>
            <h1 className="mt-4 max-w-[760px] font-display text-[38px] font-extrabold leading-tight tracking-[-0.03em] text-ink sm:text-[50px]">
              Présentez des traders. Soyez payé pour chacun.
            </h1>
            <p className="mt-4 max-w-[620px] text-[14px] leading-relaxed text-ink/55">
              Programme IB et affiliés de Fintex Capital : une commission CPA pour chaque trader qualifié, un niveau qui se recalcule chaque mois et un portail partenaire qui suit vos clients en temps réel.
            </p>
            {master && (
              <p className="mt-4 inline-flex rounded-full border border-cta/30 bg-cta/5 px-3 py-1.5 text-[12px] font-semibold text-cta">
                {`Invitation Sub-IB du Master IB ${master.toUpperCase()}`}
              </p>
            )}
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                to="/partenaire" search={search}
                className="group inline-flex items-center rounded-full bg-cta px-5 py-2.5 text-[13.5px] font-semibold text-cta-foreground shadow-[0_14px_30px_-16px_rgba(193,18,31,0.95)] hover:bg-cta/90"
              >
                Devenir partenaire
                <ArrowUpRight className="ml-1 h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </Link>
              <a href="#grille" className="inline-flex items-center rounded-full border border-ink/15 bg-white px-5 py-2.5 text-[13.5px] font-semibold text-ink/75 hover:text-ink">
                Voir la grille
              </a>
            </div>
          </div>
        </section>

        <section className="py-14 lg:py-20">
          <div className="mx-auto grid max-w-[1240px] gap-5 px-5 sm:grid-cols-2 lg:grid-cols-4 lg:px-8">
            {STEPS.map((step, index) => (
              <div key={step.title} className="rounded-2xl border border-border bg-card p-5">
                <div className="flex items-center justify-between">
                  <step.icon className="h-5 w-5 text-cta" />
                  <span className="text-[11px] font-bold text-ink/25">0{index + 1}</span>
                </div>
                <h3 className="mt-4 font-display text-[16px] font-bold text-ink">{step.title}</h3>
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink/55">{step.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="grille" className="border-y border-border bg-cream py-14 lg:py-20">
          <div className="mx-auto max-w-[1240px] px-5 lg:px-8">
            <p className="eyebrow">Grille CPA</p>
            <h2 className="mt-3 font-display text-[28px] font-extrabold tracking-[-0.025em] text-ink sm:text-[34px]">Un niveau chaque mois, pour tout le mois.</h2>
            <p className="mt-3 max-w-[640px] text-[13.5px] leading-relaxed text-ink/55">
              Votre niveau dépend du nombre de traders qualifiés dans le mois civil. Dès qu'un seuil est franchi, tous les traders du mois sont recalculés au nouveau tarif, y compris ceux acquis avant.
            </p>
            <div className="mt-8 overflow-x-auto rounded-2xl border border-border bg-card">
              <table className="w-full min-w-[520px] text-[13px]">
                <thead>
                  <tr className="border-b border-border text-left text-[11px] uppercase tracking-[0.1em] text-ink/45">
                    <th className="px-5 py-3 font-semibold">Niveau</th>
                    <th className="px-5 py-3 font-semibold">Traders qualifiés / mois</th>
                    <th className="px-5 py-3 text-right font-semibold">Commission par trader</th>
                  </tr>
                </thead>
                <tbody>
                  {levels.map((level, index) => (
                    <tr key={level.key} className="border-b border-border/70 last:border-0">
                      <td className="px-5 py-3 font-semibold text-ink">{level.name}</td>
                      <td className="tnum px-5 py-3 text-ink/60">{levels[index + 1] ? `${level.min}–${levels[index + 1].min - 1}` : `${level.min}+`}</td>
                      <td className="tnum px-5 py-3 text-right font-bold text-ink">{`$${level.rate}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {example && (
              <p className="mt-4 text-[12.5px] text-ink/50">
                {`Exemple : ${example.min + 2} traders qualifiés en un mois = niveau ${example.name}, soit ${example.min + 2} × $${example.rate} = $${(example.min + 2) * example.rate}.`}
              </p>
            )}
          </div>
        </section>

        <section className="py-14 lg:py-20">
          <div className="mx-auto grid max-w-[1240px] gap-6 px-5 lg:grid-cols-2 lg:px-8">
            <div className="rounded-2xl border border-border bg-card p-6">
              <ShieldCheck className="h-5 w-5 text-cta" />
              <h3 className="mt-3 font-display text-[18px] font-bold text-ink">Un trader qualifié, c'est</h3>
              <ul className="mt-3 space-y-2 text-[13px] leading-relaxed text-ink/60">
                <li>· Inscrit avec votre lien ou votre code partenaire</li>
                <li>· Identité vérifiée (KYC validé)</li>
                <li>{`· Dépôt réel confirmé d'au moins $${program.min_deposit}`}</li>
                <li>· Au moins un trade sur un compte réel</li>
                <li>· Contrôles anti-fraude et anti-doublon passés</li>
              </ul>
              <p className="mt-3 text-[12px] text-ink/45">Comptes démo, internes, en double ou frauduleux exclus. Une seule commission par client.</p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-6">
              <Crown className="h-5 w-5 text-cta" />
              <h3 className="mt-3 font-display text-[18px] font-bold text-ink">Master IB et Sub-IB</h3>
              <p className="mt-3 text-[13px] leading-relaxed text-ink/60">
                Les Master IB autorisés recrutent leurs propres Sub-IB avec un lien dédié et suivent leur performance. Chaque client n'a qu'un partenaire d'acquisition ; la part du Master IB, définie avec notre équipe, est prise sur la commission de l'acquisition, jamais payée deux fois.
              </p>
              <p className="mt-3 text-[12px] text-ink/45">
                {`Clôture le 1er de chaque mois, ${program.validation_days} jour(s) de rapprochement, retrait dès $${program.min_withdrawal} vers un compte vérifié.`}
              </p>
            </div>
          </div>
        </section>

        <section className="border-t border-border bg-[#0A1F44] py-14 text-white lg:py-16">
          <div className="mx-auto flex max-w-[1240px] flex-col items-start justify-between gap-6 px-5 sm:flex-row sm:items-center lg:px-8">
            <div>
              <h2 className="font-display text-[26px] font-extrabold tracking-[-0.02em]">{t("Prêt à rejoindre le programme ?")}</h2>
              <p className="mt-2 text-[13.5px] text-white/60">Créez votre compte, déposez votre candidature : votre lien est prêt dès l'activation.</p>
              <p className="mt-1 text-[12px] text-white/45">Activation après vérification KYC (particuliers) ou KYB avec documents de la société (sociétés).</p>
            </div>
            <Link to="/partenaire" search={search} className="inline-flex items-center rounded-full bg-cta px-5 py-2.5 text-[13.5px] font-semibold text-cta-foreground hover:bg-cta/90">
              Devenir partenaire
              <ArrowUpRight className="ml-1 h-4 w-4" />
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
