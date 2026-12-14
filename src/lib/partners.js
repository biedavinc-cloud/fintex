// Partner programme (IB, affiliates, Master IB / Sub-IB): rules shared by the server engine, the partner portal
// and the back-office. Browser-safe: no server imports here.

// CPA scale by qualified traders in the calendar month (UTC). The whole month's cohort is paid at the level
// reached, including traders acquired before the level changed.
export const DEFAULT_LEVELS = [
  { key: "starter", name: "Starter IB", min: 1, rate: 2 },
  { key: "silver", name: "Silver IB", min: 10, rate: 3 },
  { key: "gold", name: "Gold IB", min: 30, rate: 4 },
  { key: "platinum", name: "Platinum IB", min: 75, rate: 5 },
  { key: "master", name: "Master IB", min: 150, rate: 8 },
];

export const DEFAULT_CONFIG = {
  levels: DEFAULT_LEVELS,
  qualification: {
    // KYC approved, a confirmed real deposit and one real-money trade are always required; these set the bar.
    min_deposit: 200,
    min_trade_lots: 0.01,
    count_bot_trades: true,
    // A client who has not qualified within this many days of registering no longer earns a CPA (0 = no limit).
    window_days: 90,
    // More sign-ups than this from one IP for the same partner within 24 h sends them to compliance review.
    max_signups_per_ip: 3,
  },
  min_withdrawal: 50,
  // Days between the monthly closing (commissions → pending validation) and the move to the available balance,
  // during which deposits and trades are reconciled again.
  validation_days: 3,
  auto_approve_partners: false,
};

const num = (value, fallback, { min = 0, max = 1e9 } = {}) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : fallback;
};

export function normalizeConfig(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const q = source.qualification ?? {};
  const levels = (Array.isArray(source.levels) && source.levels.length ? source.levels : DEFAULT_LEVELS)
    .map((level, index) => ({
      key: String(level.key ?? DEFAULT_LEVELS[index]?.key ?? `level${index + 1}`).slice(0, 24),
      name: String(level.name ?? DEFAULT_LEVELS[index]?.name ?? `Niveau ${index + 1}`).slice(0, 40),
      min: Math.round(num(level.min, DEFAULT_LEVELS[index]?.min ?? 1, { min: 1, max: 100000 })),
      rate: Math.round(num(level.rate, DEFAULT_LEVELS[index]?.rate ?? 0, { min: 0, max: 10000 }) * 100) / 100,
    }))
    .sort((a, b) => a.min - b.min);
  return {
    levels,
    qualification: {
      min_deposit: num(q.min_deposit, DEFAULT_CONFIG.qualification.min_deposit, { max: 1e7 }),
      min_trade_lots: num(q.min_trade_lots, DEFAULT_CONFIG.qualification.min_trade_lots, { min: 0.01, max: 100 }),
      count_bot_trades: q.count_bot_trades === undefined ? DEFAULT_CONFIG.qualification.count_bot_trades : Boolean(q.count_bot_trades),
      window_days: Math.round(num(q.window_days, DEFAULT_CONFIG.qualification.window_days, { max: 3650 })),
      max_signups_per_ip: Math.round(num(q.max_signups_per_ip, DEFAULT_CONFIG.qualification.max_signups_per_ip, { min: 1, max: 1000 })),
    },
    min_withdrawal: num(source.min_withdrawal, DEFAULT_CONFIG.min_withdrawal, { max: 1e6 }),
    validation_days: Math.round(num(source.validation_days, DEFAULT_CONFIG.validation_days, { max: 90 })),
    auto_approve_partners: Boolean(source.auto_approve_partners ?? DEFAULT_CONFIG.auto_approve_partners),
  };
}

// Level reached with `count` qualified traders (null below the first threshold).
export function levelFor(levels, count) {
  let reached = null;
  for (const level of levels) if (count >= level.min) reached = level;
  return reached;
}

export function nextLevel(levels, count) {
  return levels.find((level) => count < level.min) ?? null;
}

export const levelByKey = (levels, key) => levels.find((level) => level.key === key) ?? null;

export const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

// First day of the UTC month of `date`, as YYYY-MM-01.
export function monthOf(date = new Date()) {
  const d = new Date(date);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

export const REFERRAL_STATUS = {
  attributed: "En cours",
  review: "En revue conformité",
  qualified: "Qualifié",
  rejected: "Non éligible",
  reversed: "Annulé",
};

export const WITHDRAWAL_STATUS = {
  pending: "En attente",
  under_review: "En revue",
  approved: "Approuvé",
  processing: "En cours de paiement",
  paid: "Payé",
  rejected: "Refusé",
};

export const PARTNER_STATUS = {
  pending: "Candidature en attente",
  active: "Actif",
  suspended: "Suspendu",
  rejected: "Refusé",
};

export const BENEFICIARY_METHODS = [
  { id: "usdt_trc20", label: "USDT (TRC20)" },
  { id: "bank", label: "Virement bancaire" },
];

export const FLAG_LABELS = {
  self_referral: "Auto-parrainage",
  internal: "Compte interne",
  same_ip_as_partner: "Même adresse IP que le partenaire",
  ip_burst: "Inscriptions multiples depuis la même IP",
  duplicate_identity: "Pièce d'identité déjà utilisée",
  duplicate_phone: "Téléphone déjà utilisé",
  duplicate_email: "Adresse e-mail en double",
  account_restricted: "Compte client restreint",
};

export const REF_COOKIE = "fx_ref";
export const REF_CODE = /^[A-Z0-9]{5,16}$/;
export const normalizeRefCode = (value) => {
  const code = String(value ?? "").trim().toUpperCase();
  return REF_CODE.test(code) ? code : null;
};

// KYB: documents a company partner must provide (latest upload of each type is the one reviewed).
export const KYB_DOCUMENTS = [
  { id: "incorporation", label: "Certificat de constitution (registre du commerce)", required: true },
  { id: "registry", label: "Statuts ou registre des administrateurs et actionnaires", required: true },
  { id: "company_address", label: "Justificatif d'adresse de la société (moins de 3 mois)", required: true },
  { id: "ubo_id", label: "Pièce d'identité des bénéficiaires effectifs (25 % et plus)", required: true },
  { id: "license", label: "Licence ou agrément (si activité réglementée)", required: false },
  { id: "other", label: "Autre document", required: false },
];
export const DOC_STATUS = { pending: "En vérification", approved: "Validé", rejected: "Refusé" };

// What still blocks activation: applicant KYC always, company documents for a company.
export function partnerRequirements({ entityType, kycStatus, documents = [] }) {
  const latest = {};
  for (const doc of documents) if (!latest[doc.doc_type] || doc.created_at > latest[doc.doc_type].created_at) latest[doc.doc_type] = doc;
  const missing = [];
  if (kycStatus !== "approved") missing.push("kyc");
  if (entityType === "company") {
    for (const doc of KYB_DOCUMENTS) if (doc.required && latest[doc.id]?.status !== "approved") missing.push(doc.id);
  }
  return { latest, missing, ready: missing.length === 0 };
}
