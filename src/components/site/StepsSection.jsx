import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

const STEPS = [
  {
    title: "Inscription",
    detail: "Nom, pays, téléphone. Deux minutes, sans paperasse.",
    meta: "2 min",
  },
  {
    title: "Vérification",
    detail: "Une pièce d'identité, vérifiée par l'équipe conformité.",
    meta: "under 24h",
  },
  {
    title: "Dépôt",
    detail: "USDT, carte bancaire, PayUnit ou virement, dès $200.",
    meta: "dès $200",
  },
  {
    title: "Trading",
    detail: "Questionnaire d'adéquation, puis vos premiers ordres en direct.",
    meta: "instant",
  },
];

export default function StepsSection() {
  return (
    <section className="border-b border-border bg-card py-14 lg:py-20">
      <div className="mx-auto max-w-[1240px] px-5 lg:px-8">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brand">Comment ça marche</p>
            <h2 className="mt-2.5 font-display text-[30px] font-extrabold leading-tight tracking-[-0.025em] text-ink sm:text-[38px]">
              De l'inscription au premier ordre.
            </h2>
          </div>
          <Link
            to="/onboarding"
            className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-brand hover:underline"
          >
            Commencer <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <ol className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-4 lg:gap-0">
          {STEPS.map((step, index) => (
            <li key={step.title} className="relative lg:pr-6">
              <div className="flex items-center gap-2 lg:block">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-brand/20 bg-brand/10 text-[11px] font-bold text-brand">
                  {index + 1}
                </span>
                {index < STEPS.length - 1 && (
                  <span className="hidden h-px flex-1 bg-gradient-to-r from-brand/25 to-transparent lg:mb-0 lg:mt-[-16px] lg:ml-10 lg:block" />
                )}
              </div>
              <div className="mt-3 lg:mt-4">
                <div className="flex items-baseline gap-2">
                  <h3 className="font-display text-[15.5px] font-bold text-ink">{step.title}</h3>
                  <span className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-ink/30">{step.meta}</span>
                </div>
                <p className="mt-1.5 max-w-[230px] text-[12px] leading-relaxed text-ink/55">{step.detail}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border pt-5 text-[11.5px] text-ink/50">
          <span>Bonus de bienvenue jusqu'à 50 %</span>
          <span className="h-3 w-px bg-border" />
          <span>Dépôts dès $200</span>
          <span className="h-3 w-px bg-border" />
          <span>Retraits dès validation du KYC</span>
          <span className="h-3 w-px bg-border" />
          <span>Fonds clients ségrégués</span>
        </div>
      </div>
    </section>
  );
}