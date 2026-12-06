import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Check } from "lucide-react";

const TIERS = [
  {
    name: "Prime",
    price: "$0",
    suffix: "sans abonnement",
    audience: "Premier compte",
    spread: "1.2 pip",
    commission: "$0",
    leverage: "1:400",
    min: "$10",
    highlight: false,
    perks: ["5 classes d'actifs", "Exécution au marché", "Support par e-mail"],
  },
  {
    name: "Pro",
    price: "$0",
    suffix: "sans abonnement",
    audience: "Traders actifs",
    spread: "1.0 pip",
    commission: "$0",
    leverage: "1:400",
    min: "$500",
    highlight: true,
    perks: ["Spreads réduits", "Traitement prioritaire", "Desk dédié"],
  },
  {
    name: "Elite",
    price: "$0",
    suffix: "sans abonnement",
    audience: "Gros volumes",
    spread: "0.8 pip",
    commission: "$0",
    leverage: "1:400",
    min: "$5,000",
    highlight: false,
    perks: ["Spreads les plus serrés", "Retraits prioritaires", "Gestionnaire de compte"],
  },
];

const ROWS = [
  ["Spread EUR/USD dès", "spread"],
  ["Commission", "commission"],
  ["Levier maximum", "leverage"],
  ["Dépôt conseillé", "min"],
];

export default function AccountTiers() {
  return (
    <section className="border-b border-border bg-cream py-14 lg:py-20">
      <div className="mx-auto max-w-[1240px] px-5 lg:px-8">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brand">Types de compte</p>
            <h2 className="mt-2.5 font-display text-[30px] font-extrabold leading-tight tracking-[-0.025em] text-ink sm:text-[38px]">
              Des tarifs qui suivent votre volume.
            </h2>
          </div>
          <p className="max-w-[360px] text-[13px] leading-relaxed text-ink/55">
            Le desk fait évoluer votre niveau selon votre activité, sans nouveau dossier ni nouveau numéro de compte.
          </p>
        </div>

        <div className="mt-8 overflow-hidden rounded-2xl border border-border bg-card">
          <div className="grid grid-cols-4 border-b border-border bg-card">
            <div className="hidden p-4 sm:block">
              <p className="text-[9.5px] uppercase tracking-[0.16em] text-ink/35">Niveau</p>
            </div>
            {TIERS.map((tier) => (
              <div
                key={tier.name}
                className={`relative border-l border-border p-4 ${tier.highlight ? "bg-brand/[0.07]" : ""}`}
              >
                {tier.highlight && (
                  <span className="absolute right-3 top-3 rounded-full bg-brand px-2 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.1em] text-white">
                    Populaire
                  </span>
                )}
                <p className="font-display text-[15px] font-bold text-ink">{tier.name}</p>
                <p className="mt-1 text-[9.5px] uppercase tracking-[0.1em] text-ink/40">{tier.audience}</p>
                <p className="mt-2.5 flex items-baseline gap-1">
                  <span className="tnum font-display text-[24px] font-extrabold leading-none text-ink">{tier.price}</span>
                  <span className="text-[10px] text-ink/40">{tier.suffix}</span>
                </p>
              </div>
            ))}
          </div>

          {ROWS.map(([label, key]) => (
            <div key={key} className="grid grid-cols-4 border-b border-border last:border-0">
              <div className="p-3 text-[11.5px] font-medium text-ink/50">{label}</div>
              {TIERS.map((tier) => (
                <div
                  key={tier.name}
                  className={`tnum border-l border-border p-3 text-[12px] font-semibold text-ink ${
                    tier.highlight ? "bg-brand/[0.04]" : ""
                  }`}
                >
                  {tier[key]}
                </div>
              ))}
            </div>
          ))}

          <div className="grid grid-cols-4 border-b border-border">
            <div className="p-3 text-[11.5px] font-medium text-ink/50">Inclus</div>
            {TIERS.map((tier) => (
              <div key={tier.name} className={`border-l border-border p-3 ${tier.highlight ? "bg-brand/[0.04]" : ""}`}>
                <ul className="space-y-1">
                  {tier.perks.map((perk) => (
                    <li key={perk} className="flex items-start gap-1.5 text-[10.5px] leading-snug text-ink/60">
                      <Check className="mt-[2px] h-3 w-3 shrink-0 text-up" strokeWidth={3} />
                      {perk}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-4">
            <div className="hidden sm:block" />
            {TIERS.map((tier) => (
              <div key={tier.name} className={`border-l border-border p-3 ${tier.highlight ? "bg-brand/[0.07]" : ""}`}>
                <Link
                  to="/onboarding"
                  className={`inline-flex w-full items-center justify-center gap-1 rounded-full px-3 py-2 text-[10.5px] font-bold uppercase tracking-[0.1em] ${
                    tier.highlight
                      ? "bg-brand text-white hover:bg-brand/90"
                      : "border border-ink/15 text-ink hover:bg-navy hover:text-white"
                  }`}
                >
                  Choisir {tier.name}
                  <ArrowUpRight className="h-3 w-3" />
                </Link>
              </div>
            ))}
          </div>
        </div>

        <p className="mt-3 text-[10.5px] text-ink/40">
          Spreads moyens sur EUR/USD en séance de Londres, hors frais de financement overnight. Le levier dépend de l'instrument et de votre profil.
        </p>
      </div>
    </section>
  );
}