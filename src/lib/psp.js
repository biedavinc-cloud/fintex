// Payment providers exposed to clients. Settlement is validated by the desk
// from the admin back-office (USDT / PayUnit / PayPal references).
// Legal floor for a deposit (counsel's requirement): the desk can raise it in Settings, never lower it.
export const MIN_DEPOSIT = 200;
export const effectiveMinDeposit = (settings) => Math.max(MIN_DEPOSIT, Number(settings?.min_deposit ?? MIN_DEPOSIT) || MIN_DEPOSIT);
export const MIN_WITHDRAWAL = 10;

export const PROVIDERS = [
  {
    id: "paypal_checkout",
    label: "Carte bancaire",
    tag: "Carte bancaire · Visa, Mastercard, Amex",
    note: "Paiement par carte directement sur cette page, sans redirection (sécurisé par PayPal). Crédit automatique dès confirmation.",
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
    note: "Page de paiement sécurisée PayUnit (Mobile Money, carte). Montant en USD, crédit automatique dès confirmation.",
  },
  {
    id: "korapay",
    label: "Korapay",
    tag: "Carte · Virement · Mobile Money",
    note: "Page de paiement sécurisée Korapay (carte, virement, Mobile Money). Montant en USD, crédit automatique dès confirmation.",
  },
  {
    id: "zota",
    label: "Zota",
    tag: "Carte · Méthodes locales",
    note: "Page de paiement sécurisée Zota (carte bancaire et méthodes de paiement locales). Montant en USD, crédit automatique dès confirmation.",
  },
  {
    id: "cpay",
    label: "Crypto (CPAY)",
    tag: "USDT · USDC · BTC · ETH",
    note: "Page de paiement sécurisée CPAY : choisissez la crypto et le réseau, puis envoyez le montant affiché. Crédit automatique dès confirmation sur la blockchain.",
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
    case "korapay":
      return vaults.has("korapay");
    case "zota":
      return vaults.has("zota");
    case "cpay":
      return vaults.has("cpay");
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

// Providers whose payment happens on the PSP's own secure page (redirect, then server-side confirmation).
export const HOSTED_CHECKOUT = ["payunit", "korapay", "zota", "cpay"];
export const isHostedCheckout = (id) => HOSTED_CHECKOUT.includes(id);

export const providerLabel = (id) => PROVIDERS.find((provider) => provider.id === id)?.label ?? id;

// Hosted checkout providers are not offered for payouts.
// Payout methods (details asked for each one: lib/payouts.js).
export const WITHDRAWAL_PROVIDERS = ["usdt_trc20", "payunit", "paypal", "bank_transfer"];

export function buildInstructions(provider, amount, reference, settings = {}) {
  const amountText = `${Number(amount).toLocaleString("en-US")} USD`;
  const lines = [];
  if (provider === "paypal_checkout") {
    lines.push(`Montant à régler : ${amountText} par carte via PayPal Checkout.`);
    lines.push(`Lien de paiement : ${settings.paypal_checkout_link || "communiqué par le desk à réception de la demande"}.`);
    lines.push("Après paiement, déclarez l'identifiant de transaction PayPal : le desk vérifie la réception et crédite votre compte.");
  } else if (provider === "izichange_usdt" || provider === "usdt_trc20") {
    lines.push(`Montant à envoyer : ${Number(amount).toLocaleString("en-US")} USDT, réseau TRON (TRC20) uniquement.`);
    lines.push(`Adresse de dépôt : ${settings.usdt_address || "à configurer par le desk"}.`);
    lines.push("Les frais de réseau sont à votre charge : si votre plateforme les déduit du montant envoyé, c'est le montant reçu qui est crédité.");
    lines.push("Une fois l'envoi effectué, collez le hash de la transaction (TxID, 64 caractères) : il est vérifié sur la blockchain et votre compte est crédité automatiquement.");
  } else if (provider === "korapay" || provider === "zota") {
    lines.push(`Montant du dépôt : ${amountText}, à régler sur la page de paiement sécurisée ${provider === "korapay" ? "Korapay" : "Zota"}.`);
    lines.push("Votre compte est crédité automatiquement dès la confirmation du paiement.");
  } else if (provider === "cpay") {
    lines.push(`Montant du dépôt : ${amountText}, à régler en crypto (USDT, USDC, BTC ou ETH) sur la page de paiement sécurisée CPAY.`);
    lines.push("Envoyez exactement le montant affiché, sur le réseau indiqué : votre compte est crédité automatiquement dès la confirmation sur la blockchain.");
  } else if (provider === "payunit") {
    lines.push(`Montant à régler : ${amountText} via PayUnit.`);
    lines.push(`Identifiant marchand : ${settings.payunit_merchant || "à configurer par le desk"}.`);
  } else if (provider === "paypal") {
    lines.push(`Montant à envoyer : ${amountText} via PayPal (option « Envoyer à un proche » pour éviter les frais).`);
    lines.push(`Compte destinataire : ${settings.paypal_email || "à configurer par le desk"}.`);
    lines.push(`Indiquez la référence ${reference} dans le message du paiement, puis déclarez l'identifiant de transaction PayPal.`);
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
  // Only a bank transfer carries a free-text reference the desk can match.
  if (!["usdt_trc20", "izichange_usdt", "paypal", "korapay", "zota", "cpay"].includes(provider)) {
    lines.push(`Référence à indiquer impérativement dans le libellé : ${reference}.`);
  }
  return lines.join("\n");
}
// Wording of the "declare my payment" field for each method.
export function declarationCopy(provider) {
  if (provider === "usdt_trc20" || provider === "izichange_usdt") {
    return {
      label: "Hash de la transaction (TxID)",
      placeholder: "64 caractères, par ex. 3f9a…c21e",
      help: "Sur Binance : Portefeuille → Historique des transactions → votre retrait USDT → TxID. Collez-le ici : la transaction est vérifiée sur la blockchain et votre compte est crédité automatiquement.",
      compact: true,
    };
  }
  if (provider === "paypal" || provider === "paypal_checkout") {
    return {
      label: "Identifiant de transaction PayPal",
      placeholder: "17 caractères, par ex. 8AB12345CD678901E",
      help: "Dans PayPal : Activité → votre paiement → « Identifiant de transaction ». Le desk vérifie la réception et crédite votre compte.",
      compact: true,
    };
  }
  return {
    label: "Référence du virement",
    placeholder: "Référence bancaire ou numéro d'opération",
    help: "Indiquez la référence de votre virement : le desk vérifie la réception des fonds et crédite votre compte.",
    compact: false,
  };
}

// A TRON transaction hash: 64 hexadecimal characters (an optional 0x prefix is accepted).
export const isTronHash = (value) => /^(0x)?[0-9a-fA-F]{64}$/.test(String(value ?? "").trim());
