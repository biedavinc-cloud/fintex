// Payment providers exposed to clients. Settlement is validated by the desk
// from the admin back-office (USDT / PayUnit / PayPal references).
export const MIN_DEPOSIT = 10;
export const MIN_WITHDRAWAL = 10;

export const PROVIDERS = [
  {
    id: "paypal_checkout",
    label: "Carte bancaire",
    tag: "PayPal Checkout · Visa, Mastercard",
    note: "Paiement sécurisé PayPal (compte PayPal ou carte bancaire). Crédit automatique dès confirmation.",
  },
  {
    id: "izichange_usdt",
    label: "USDT (crypto)",
    tag: "iZiChange · TRC20",
    note: "Réseau TRC20 uniquement. Envoyez le montant exact en USDT.",
  },
  {
    id: "usdt_trc20",
    label: "USDT (TRC20)",
    tag: "Réseau TRC20",
    note: "Envoyez le montant exact en USDT (réseau TRC20), puis collez le hash : vérification on-chain et crédit automatique.",
  },
  {
    id: "payunit",
    label: "PayUnit",
    tag: "Mobile Money · Carte",
    note: "Page de paiement sécurisée PayUnit (Orange Money, MTN Mobile Money, carte), réglée en XAF au taux du jour. Crédit automatique dès confirmation.",
  },
  {
    id: "paypal",
    label: "PayPal",
    tag: "Compte PayPal",
    note: "Envoyez le montant à l'adresse PayPal du desk, en USD.",
  },
  {
    id: "bank_transfer",
    label: "Virement bancaire",
    tag: "SWIFT · SEPA",
    note: "Virement au nom de Fintex Capital, référence obligatoire.",
  },
];

// Providers switched off by the desk (admin > Paramètres > PSP). Everything is on by default.
export function isProviderEnabled(settings, id) {
  const disabled = Array.isArray(settings?.disabled_providers) ? settings.disabled_providers : [];
  return !disabled.includes(id);
}

// A deposit method is offered only when the desk switched it on AND it can actually be paid: settlement
// details filled in (Paramètres) or PSP credentials stored (coffres-forts). `vaults` = configuredVaults().
export function isProviderConfigured(settings = {}, id, vaults = new Set()) {
  switch (id) {
    case "payunit":
      return vaults.has("payunit");
    case "paypal_checkout":
      return vaults.has("paypal") || Boolean(settings.paypal_checkout_link);
    case "usdt_trc20":
      return Boolean(settings.usdt_address);
    case "izichange_usdt":
      return vaults.has("izichange") && Boolean(settings.usdt_address);
    case "paypal":
      return Boolean(settings.paypal_email);
    case "bank_transfer":
      return Boolean(settings.bank_iban || settings.bank_account_number);
    default:
      return false;
  }
}

export const isProviderAvailable = (settings, id, vaults) =>
  isProviderEnabled(settings, id) && isProviderConfigured(settings ?? {}, id, vaults);

export const providerLabel = (id) => PROVIDERS.find((provider) => provider.id === id)?.label ?? id;

// Hosted checkout providers are not offered for payouts.
export const WITHDRAWAL_PROVIDERS = ["izichange_usdt", "usdt_trc20", "payunit", "paypal", "bank_transfer"];

export function buildInstructions(provider, amount, reference, settings = {}) {
  const amountText = `${Number(amount).toLocaleString("en-US")} USD`;
  const lines = [];
  if (provider === "paypal_checkout") {
    lines.push(`Montant à régler : ${amountText} par carte via PayPal Checkout.`);
    lines.push(`Lien de paiement : ${settings.paypal_checkout_link || "communiqué par le desk à réception de la demande"}.`);
    lines.push("Après paiement, déclarez la référence PayPal pour validation et crédit sur votre compte réel.");
  } else if (provider === "izichange_usdt" || provider === "usdt_trc20") {
    lines.push(`Montant à envoyer : ${amountText} en USDT (réseau ${settings.usdt_network || "TRC20"}).`);
    lines.push(`Adresse de dépôt : ${settings.usdt_address || "à configurer par le desk"}.`);
    lines.push("Montant crédité en USD sur votre compte réel après vérification du desk.");
  } else if (provider === "payunit") {
    lines.push(`Montant à régler : ${amountText} via PayUnit.`);
    lines.push(`Identifiant marchand : ${settings.payunit_merchant || "à configurer par le desk"}.`);
  } else if (provider === "paypal") {
    lines.push(`Montant à envoyer : ${amountText} via PayPal.`);
    lines.push(`Compte destinataire : ${settings.paypal_email || "à configurer par le desk"}.`);
  } else {
    lines.push(`Montant à virer : ${amountText}.`);
    if (settings.bank_iban || settings.bank_account_number) {
      lines.push(`Bénéficiaire : ${settings.bank_beneficiary || "Fintex Capital"}.`);
      if (settings.bank_name) lines.push(`Banque : ${settings.bank_name}.`);
      if (settings.bank_iban) lines.push(`IBAN : ${settings.bank_iban}.`);
      if (settings.bank_account_number) lines.push(`Numéro de compte : ${settings.bank_account_number}.`);
      if (settings.bank_swift) lines.push(`BIC / SWIFT : ${settings.bank_swift}.`);
    } else {
      lines.push("Coordonnées bancaires communiquées par le desk à réception de la demande.");
    }
  }
  lines.push(`Référence à indiquer impérativement : ${reference}.`);
  return lines.join("\n");
}