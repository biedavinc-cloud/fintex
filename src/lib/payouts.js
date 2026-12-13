// Where a client receives a withdrawal: the details asked for each payout method, their validation and the
// one-line summary shown to the desk. Shared by the withdrawal form (client) and createWithdrawalOrder.

export const TRON_ADDRESS = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;
const INVISIBLE = /[\s\u200B-\u200D\uFEFF]/g;

// Pasting from an exchange app sometimes duplicates the text ("TabcTabc") or adds spaces / invisible
// characters: keep a single, clean copy.
// `valid` (optional) tells a value that is already well-formed: it is then never shortened.
export function cleanPasted(text, { compact = false, valid } = {}) {
  let value = stripInvisible(text, { compact });
  if (valid?.(value)) return value;
  const half = value.length / 2;
  if (value.length >= 16 && Number.isInteger(half) && value.slice(0, half) === value.slice(half)) value = value.slice(0, half);
  const spaced = value.split(/\s+/);
  if (spaced.length === 2 && spaced[0] === spaced[1]) value = spaced[0];
  return value;
}

// While typing: only invisible characters (and spaces in compact fields) are removed, nothing is deduplicated.
export function stripInvisible(text, { compact = false } = {}) {
  const value = String(text ?? "").replace(/[\u200B-\u200D\uFEFF]/g, "");
  return compact ? value.replace(INVISIBLE, "") : value;
}

// onPaste handler: replaces the field with the clean pasted value instead of inserting it at the caret.
export const replaceOnPaste = (setter, options) => (event) => {
  const text = event.clipboardData?.getData("text");
  if (text == null) return;
  event.preventDefault();
  setter(cleanPasted(text, options));
};

export const PAYOUT_METHODS = {
  usdt_trc20: {
    label: "USDT (TRC20)",
    help: "Adresse USDT sur le réseau TRON (TRC20) : Binance, Trust Wallet, OKX… Vérifiez bien le réseau : un envoi sur une adresse d'un autre réseau est perdu.",
    fields: [
      { key: "address", label: "Adresse USDT TRC20", kind: "tron", placeholder: "T… (34 caractères)", required: true },
      { key: "address_confirm", label: "Confirmez l'adresse", kind: "tron", placeholder: "Collez la même adresse", required: true, confirmOf: "address", transient: true },
    ],
  },
  payunit: {
    label: "Mobile Money",
    help: "Le montant en USD est envoyé sur votre compte Mobile Money, converti au taux du jour sans frais Fintex.",
    fields: [
      { key: "operator", label: "Opérateur", kind: "select", options: ["Orange Money", "MTN Mobile Money"], required: true },
      { key: "phone", label: "Numéro Mobile Money (avec indicatif)", kind: "phone", placeholder: "+XXX XX XXX XXXX", required: true },
      { key: "holder", label: "Nom du titulaire du compte", kind: "name", required: true, prefillName: true },
    ],
  },
  paypal: {
    label: "PayPal",
    help: "Le paiement est envoyé en USD sur ce compte PayPal.",
    fields: [{ key: "email", label: "E-mail du compte PayPal", kind: "email", placeholder: "vous@exemple.com", required: true }],
  },
  bank_transfer: {
    label: "Virement bancaire",
    help: "Virement SWIFT en USD vers un compte à votre nom (1 à 3 jours ouvrés selon la banque).",
    fields: [
      { key: "holder", label: "Titulaire du compte", kind: "name", required: true, prefillName: true },
      { key: "bank_name", label: "Banque", kind: "text", required: true },
      { key: "account", label: "IBAN ou numéro de compte", kind: "account", required: true },
      { key: "swift", label: "Code BIC / SWIFT", kind: "swift", placeholder: "8 ou 11 caractères", required: true },
      { key: "country", label: "Pays de la banque", kind: "text", required: true },
    ],
  },
};

export const PAYOUT_PROVIDERS = Object.keys(PAYOUT_METHODS);

const normName = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim();

// True when every word of the KYC name appears in the holder name (order and accents ignored).
export function holderMatches(holder, kycName) {
  const a = normName(holder).split(" ").filter(Boolean);
  const b = normName(kycName).split(" ").filter(Boolean);
  return b.length > 0 && b.every((word) => a.includes(word));
}

export function validatePayout(method, raw = {}) {
  const spec = PAYOUT_METHODS[method];
  if (!spec) return { error: "Ce moyen de paiement n'est pas disponible pour les retraits." };
  const clean = {};
  for (const field of spec.fields) {
    let value = String(raw[field.key] ?? "").trim();
    if (["tron", "account", "swift"].includes(field.kind)) value = cleanPasted(value, { compact: true });
    if (field.kind === "swift" || field.kind === "account") value = value.toUpperCase();
    if (field.kind === "phone") value = value.replace(/[^\d+]/g, "");
    if (field.required && !value) return { error: `Renseignez : ${field.label}.`, field: field.key };
    if (value.length > 160) return { error: `${field.label} : valeur trop longue.`, field: field.key };
    if (field.kind === "tron" && !TRON_ADDRESS.test(value)) {
      return { error: "Adresse TRC20 invalide : elle commence par T et compte 34 caractères.", field: field.key };
    }
    if (field.confirmOf && value !== clean[field.confirmOf]) {
      return { error: "Les deux adresses ne correspondent pas.", field: field.key };
    }
    if (field.kind === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) return { error: "Adresse e-mail invalide.", field: field.key };
    if (field.kind === "phone" && !/^\+\d{8,15}$/.test(value)) {
      return { error: "Numéro invalide : indiquez l'indicatif pays, par exemple +971 50 000 0000.", field: field.key };
    }
    if (field.kind === "swift" && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(value)) return { error: "Code BIC / SWIFT invalide.", field: field.key };
    if (field.kind === "account" && !/^[A-Z0-9]{6,34}$/.test(value)) return { error: "IBAN ou numéro de compte invalide.", field: field.key };
    if (field.kind === "select" && field.options && !field.options.includes(value)) return { error: `Choisissez : ${field.label}.`, field: field.key };
    if (!field.transient) clean[field.key] = value;
  }
  return { clean, summary: payoutSummary(method, clean) };
}

export function payoutSummary(method, d = {}) {
  switch (method) {
    case "usdt_trc20":
      return `USDT TRC20 · ${d.address ?? ""}`;
    case "payunit":
      return `${d.operator ?? "Mobile Money"} · ${d.phone ?? ""} · ${d.holder ?? ""}`;
    case "paypal":
      return `PayPal · ${d.email ?? ""}`;
    case "bank_transfer":
      return `${d.holder ?? ""} · ${d.bank_name ?? ""} · ${d.account ?? ""} · ${d.swift ?? ""} · ${d.country ?? ""}`;
    default:
      return "";
  }
}

export const payoutFieldLabel = (method, key) => PAYOUT_METHODS[method]?.fields.find((f) => f.key === key)?.label ?? key;
