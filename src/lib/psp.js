// Payment providers exposed to clients. Settlement is validated by the desk
// from the admin back-office (USDT / PayUnit / PayPal references).
export const MIN_DEPOSIT = 10;
export const MIN_WITHDRAWAL = 10;

export const PROVIDERS = [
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
    note: "Envoyez le montant exact en USDT sur l'adresse du desk, réseau TRC20 uniquement.",
  },
  {
    id: "payunit",
    label: "PayUnit",
    tag: "Mobile Money · Carte",
    note: "Paiement via la passerelle PayUnit (Orange Money, MTN, carte).",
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

export const providerLabel = (id) => PROVIDERS.find((provider) => provider.id === id)?.label ?? id;

export const WITHDRAWAL_PROVIDERS = ["izichange_usdt", "usdt_trc20", "payunit", "paypal", "bank_transfer"];

export function buildInstructions(provider, amount, reference, settings = {}) {
  const amountText = `${Number(amount).toLocaleString("en-US")} USD`;
  const lines = [];
  if (provider === "izichange_usdt" || provider === "usdt_trc20") {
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
    lines.push("Coordonnées bancaires communiquées par le desk à réception de la demande.");
  }
  lines.push(`Référence à indiquer impérativement : ${reference}.`);
  return lines.join("\n");
}