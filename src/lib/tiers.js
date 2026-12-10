// Account tiers — the single source of truth for the landing page, the fee schedule, the deposit form and
// the back-office. Every tier trades every instrument with no subscription: the tier sets the spread and the
// commission (lib/pricing.js, editable in the back-office) and the service level. Minimum deposits unlock a tier.
// Prime and Pro are spread-only; Elite is a raw-spread account with a commission per lot.
import { getInstrument } from "@/lib/instruments";
import { spreadPips } from "@/lib/pricing";

export const TIERS = [
  {
    key: "prime",
    name: "Prime",
    minDeposit: 200,
    audience: "Premier compte",
    perks: ["5 classes d'actifs", "Exécution au marché", "Support par e-mail"],
  },
  {
    key: "pro",
    name: "Pro",
    minDeposit: 500,
    audience: "Traders actifs",
    highlight: true,
    perks: ["Spreads réduits, sans commission", "Traitement prioritaire", "Desk dédié"],
  },
  {
    key: "elite",
    name: "Elite",
    minDeposit: 5000,
    audience: "Gros volumes",
    perks: ["Spreads bruts + commission par lot", "Retraits prioritaires", "Gestionnaire de compte"],
  },
];

export const LEVERAGE_LABEL = "1:400";

export const tierOf = (value) =>
  TIERS.find((tier) => tier.key === String(value ?? "").toLowerCase() || tier.name === value) ?? TIERS[0];
export const tierRank = (value) => TIERS.indexOf(tierOf(value));

// EUR/USD spread of a tier, for marketing tables.
// Effective spread (back-office spread or minimum rule), at the reference price.
export const eurusdSpread = (value) => (getInstrument("EUR/USD") ? spreadPips("EUR/USD", tierOf(value).key) : null);
