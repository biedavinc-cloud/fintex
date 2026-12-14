import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { getDepositState, getProfile, loadAccount, round2 } from "@/lib/clients.server";
import { normalizeAutomation } from "@/lib/automation";
import { bonusPercent } from "@/lib/bonus";
import { dispatchCrmEvent, getPlatformSettings } from "@/lib/crm.server";
import {
  MIN_DEPOSIT, effectiveMinDeposit,
  MIN_WITHDRAWAL,
  PROVIDERS,
  WITHDRAWAL_PROVIDERS,
  buildInstructions,
  isProviderAvailable,
  isProviderEnabled,
  providerLabel,
} from "@/lib/psp";
import { configuredVaults } from "@/lib/vault.server";
import { bonusState } from "@/lib/wagering";
import { positionPnl, requiredMargin } from "@/lib/instruments";
import { exitFromQuote } from "@/lib/market";
import { getStoredQuotes } from "@/lib/market-data.server";
import { clientOrderView } from "@/lib/orders";
import { validatePayout } from "@/lib/payouts";
import { tierOf, tierRank } from "@/lib/tiers";
import { getRequest } from "@tanstack/react-start/server";
import { appUrl } from "@/lib/email.server";
import { autoConfirmUsdt, confirmHostedOrder } from "@/lib/deposits.server";
import { COUNTRY_CODES } from "@/lib/country-codes";
import { payunitInitialize, usdToXafRate } from "@/lib/payunit.server";
import { paypalCreateCardOrder, paypalPublicConfig } from "@/lib/paypal.server";

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);
const PROVIDER = z.enum(["paypal_checkout", "izichange_usdt", "usdt_trc20", "payunit", "korapay", "zota", "cpay", "paypal", "bank_transfer"]);

const makeReference = (prefix) =>
  `${prefix}-${Date.now().toString(36).toUpperCase()}${Math.floor(Math.random() * 900 + 100)}`;

// Thresholds and welcome bonus configured by the desk (admin > Paramètres).
export const getFundsSettings = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const settings = await getPlatformSettings(context.getDb());
    const vaults = await configuredVaults().catch(() => new Set());
    const profile = await getProfile(context.getDb(), context.user.id).catch(() => null);
    return {
      min_deposit: effectiveMinDeposit(settings),
      min_withdrawal: Number(settings?.min_withdrawal ?? MIN_WITHDRAWAL),
      welcome_bonus_enabled: Boolean(settings?.welcome_bonus_enabled),
      welcome_bonus_percent: bonusPercent(settings, "payunit"),
      welcome_bonus_crypto_percent: bonusPercent(settings, "usdt_trc20"),
      bonus_type: settings?.bonus_type ?? "percent",
      bonus_fixed: Number(settings?.bonus_fixed ?? 0),
      bonus_rule: settings?.bonus_rule ?? "first_deposit",
      bonus_min_deposit: Number(settings?.bonus_min_deposit ?? 0),
      bonus_max: Number(settings?.bonus_max ?? 0),
      bonus_wagering_multiplier: Number(settings?.bonus_wagering_multiplier ?? 1),
      bonus_min_volume: Number(settings?.bonus_min_volume ?? 0),
      paypal_checkout_link: settings?.paypal_checkout_link ?? "",
      deposit_note: settings?.deposit_note ?? "",
      withdrawal_note: settings?.withdrawal_note ?? "",
      saved_payouts: profile?.payout_methods ?? {},
      kyc_name: profile?.full_name ?? "",
      disabled_providers: Array.isArray(settings?.disabled_providers) ? settings.disabled_providers : [],
      deposit_providers: PROVIDERS.filter((p) => isProviderAvailable(settings, p.id, vaults)).map((p) => p.id),
      paypal_api: vaults.has("paypal"),
      protection: normalizeAutomation(settings?.automation ?? null).protection,
      first_deposit_done: (await getDepositState(context.getDb().asServiceRole, context.user.id)).completed > 0,
    };
  });

export const listMyOrders = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) =>
    asList(
      await context
        .getDb()
        .entities.PaymentOrder.filter({ created_by_id: context.user.id }, { sort: "-created_date", limit: 40 })
    ).map(clientOrderView)
  );

export const createDepositOrder = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      amount: z.number().min(1).max(250000),
      provider: PROVIDER,
      tier: z.enum(["prime", "pro", "elite"]).optional(),
      // Opt-in to protected trades (first deposit only, checked again when the deposit is credited).
      protection: z.boolean().optional(),
    })
  )
  .handler(async ({ data, context }) => {
    const db = context.getDb();
    const settings = await getPlatformSettings(db);
    const minDeposit = effectiveMinDeposit(settings);
    if (data.amount < minDeposit) throw new Error(`Le dépôt minimum est de ${minDeposit} USD.`);
    if (!isProviderAvailable(settings, data.provider, await configuredVaults())) {
      throw new Error("Ce moyen de paiement est momentanément indisponible.");
    }
    // Account type chosen with the deposit: an upgrade needs at least that tier's minimum deposit.
    const current = await loadAccount(db.asServiceRole, context.user.id);
    const wanted = data.tier ? tierOf(data.tier) : null;
    const upgrade = wanted && tierRank(wanted.key) > tierRank(current.tier) ? wanted : null;
    if (upgrade && data.amount < upgrade.minDeposit) {
      throw new Error(`Le compte ${upgrade.name} demande un dépôt minimum de ${upgrade.minDeposit} USD.`);
    }
    // No KYC needed to deposit: identity is verified before the first withdrawal.
    const profile = await getProfile(db, context.user.id, { create: true });
    const reference = makeReference("DEP");
    const order = await db.entities.PaymentOrder.create({
      type: "deposit",
      provider: data.provider,
      amount: round2(data.amount),
      currency: "USD",
      status: "pending",
      reference,
      requested_tier: upgrade?.key ?? null,
      protection_requested: Boolean(data.protection),
      instructions: buildInstructions(data.provider, data.amount, reference, settings ?? {}),
      client_name: profile.full_name,
      client_email: context.user.email,
    });
    await db.entities.Transaction.create({
      type: "deposit",
      amount: round2(data.amount),
      currency: "USD",
      method: providerLabel(data.provider),
      status: "pending",
      reference,
      note: "Dépôt en attente de validation par le desk",
    });
    await dispatchCrmEvent(db, "deposit.requested", {
      client_id: context.user.id,
      client: { email: context.user.email, name: profile.full_name },
      payment: { reference, amount: data.amount, provider: data.provider },
    });
    if (data.provider === "payunit") return startPayunitCheckout(db, order);
    if (data.provider === "korapay") return startKorapayCheckout(db, order, profile, context.user);
    if (data.provider === "zota") return startZotaCheckout(db, order, profile, context.user);
    if (data.provider === "cpay") return startCpayCheckout(db, order);
    if (data.provider === "paypal_checkout" && (await configuredVaults()).has("paypal")) return startPaypalCheckout(db, order);
    return clientOrderView(order);
  });

// PayUnit: hosted checkout in XAF. The client is redirected to PayUnit and the deposit is credited
// automatically once PayUnit confirms the payment (webhook, return page or cron sweep).
async function startPayunitCheckout(db, order) {
  const service = db.asServiceRole;
  const transactionId = order.reference.replace(/[^A-Za-z0-9]/g, "");
  try {
    const rate = await usdToXafRate();
    const amountXaf = Math.ceil(order.amount * rate);
    const request = getRequest();
    const { url, providerId } = await payunitInitialize({
      transactionId,
      amountXaf,
      returnUrl: appUrl(request, `/gestion-fonds?payunit=${encodeURIComponent(order.id)}`),
      notifyUrl: appUrl(request, "/api/payunit/notify"),
    });
    const updated = await service.entities.PaymentOrder.update(order.id, {
      psp_transaction_id: transactionId,
      psp_provider_id: providerId,
      amount_xaf: amountXaf,
      xaf_rate: Math.round(rate * 1000) / 1000,
      checkout_url: url,
      instructions: `Montant du dépôt : ${order.amount} USD, à régler sur la page de paiement sécurisée PayUnit (Mobile Money ou carte). Votre compte est crédité automatiquement dès la confirmation du paiement.`,
    });
    return clientOrderView(updated);
  } catch (error) {
    await service.entities.PaymentOrder.update(order.id, { status: "cancelled", admin_note: "Paiement PayUnit non initialisé" }).catch(() => null);
    const tx = asList(await service.entities.Transaction.filter({ reference: order.reference, created_by_id: order.created_by_id }));
    if (tx[0]) await service.entities.Transaction.update(tx[0].id, { status: "failed", note: "Paiement PayUnit non initialisé" }).catch(() => null);
    throw error;
  }
}

async function failCheckout(service, order, label) {
  await service.entities.PaymentOrder.update(order.id, { status: "cancelled", admin_note: `Paiement ${label} non initialisé` }).catch(() => null);
  const tx = asList(await service.entities.Transaction.filter({ reference: order.reference, created_by_id: order.created_by_id }));
  if (tx[0]) await service.entities.Transaction.update(tx[0].id, { status: "failed", note: `Paiement ${label} non initialisé` }).catch(() => null);
}

// Korapay: hosted checkout (card, bank transfer, mobile money). Credited after Korapay confirms the charge
// (webhook, return page or cron sweep), always re-read from Korapay.
async function startKorapayCheckout(db, order, profile, user) {
  const service = db.asServiceRole;
  const reference = order.reference.replace(/[^A-Za-z0-9-]/g, "");
  try {
    const { korapayInitialize } = await import("@/lib/korapay.server");
    const request = getRequest();
    const result = await korapayInitialize({
      reference,
      usdAmount: order.amount,
      orderId: order.id,
      customer: { name: profile.full_name, email: user.email },
      redirectUrl: appUrl(request, `/gestion-fonds?psp=${encodeURIComponent(order.id)}`),
      notificationUrl: appUrl(request, "/api/korapay/notify"),
    });
    const updated = await service.entities.PaymentOrder.update(order.id, {
      psp_transaction_id: reference,
      psp_amount: result.amount,
      psp_currency: result.currency,
      psp_rate: result.rate,
      checkout_url: result.url,
    });
    return clientOrderView(updated);
  } catch (error) {
    await failCheckout(service, order, "Korapay");
    throw error;
  }
}

// CPAY: crypto checkout priced at the exact USD amount (one checkout per deposit). Credited once CPAY reports
// a completed charge, re-read from the API (return page, callback or cron sweep).
async function startCpayCheckout(db, order) {
  const service = db.asServiceRole;
  try {
    const { cpayCreateCheckout } = await import("@/lib/cpay.server");
    const request = getRequest();
    const result = await cpayCreateCheckout({
      reference: order.reference,
      usdAmount: order.amount,
      orderId: order.id,
      returnUrl: appUrl(request, `/gestion-fonds?psp=${encodeURIComponent(order.id)}`),
    });
    const updated = await service.entities.PaymentOrder.update(order.id, {
      psp_transaction_id: result.checkoutId,
      psp_provider_id: result.identifier,
      psp_amount: result.amount,
      psp_currency: result.currency,
      checkout_url: result.url,
    });
    return clientOrderView(updated);
  } catch (error) {
    await failCheckout(service, order, "CPAY");
    throw error;
  }
}

// Zota: hosted deposit page. Zota asks for the customer's postal address, so the profile must hold it.
async function startZotaCheckout(db, order, profile, user) {
  const service = db.asServiceRole;
  const countryCode = COUNTRY_CODES[profile.country];
  if (!profile.address || !profile.city || !profile.postal_code || !countryCode || !profile.phone) {
    await failCheckout(service, order, "Zota");
    throw new Error("Complétez votre adresse (adresse, ville, code postal, pays et téléphone) dans votre profil avant un dépôt par Zota.");
  }
  const merchantOrderId = order.reference.replace(/[^A-Za-z0-9]/g, "");
  try {
    const { zotaDeposit } = await import("@/lib/zota.server");
    const request = getRequest();
    const [first, ...rest] = String(profile.full_name || "").trim().split(/\s+/);
    const result = await zotaDeposit({
      merchantOrderId,
      usdAmount: order.amount,
      customer: {
        email: user.email,
        firstName: first || "Client",
        lastName: rest.join(" ") || first || "Fintex",
        address: profile.address.slice(0, 128),
        city: profile.city.slice(0, 64),
        zip: profile.postal_code.slice(0, 15),
        countryCode,
        phone: String(profile.phone).replace(/[^+\d-]/g, "").slice(0, 15),
        ip: request?.headers?.get("cf-connecting-ip") ?? "127.0.0.1",
        language: request?.headers?.get("cookie")?.includes("fx_lang=fr") ? "fr" : "en",
      },
      redirectUrl: appUrl(request, `/gestion-fonds?psp=${encodeURIComponent(order.id)}`),
      checkoutUrl: appUrl(request, "/gestion-fonds"),
      callbackUrl: appUrl(request, "/api/zota/notify"),
    });
    const updated = await service.entities.PaymentOrder.update(order.id, {
      psp_transaction_id: merchantOrderId,
      psp_provider_id: result.orderId,
      psp_amount: result.amount,
      psp_currency: result.currency,
      psp_rate: result.rate,
      checkout_url: result.url,
    });
    return clientOrderView(updated);
  } catch (error) {
    await failCheckout(service, order, "Zota");
    throw error;
  }
}

// PayPal Checkout (Orders API): the client approves on PayPal (account or card), the capture on return
// (or by the cron sweep) credits the deposit.
async function startPaypalCheckout(db, order) {
  const service = db.asServiceRole;
  try {
    // Card only, in our page: no redirection to PayPal (PaypalCardForm renders the secure card fields).
    const { id } = await paypalCreateCardOrder({ reference: order.reference, orderId: order.id, amount: order.amount });
    const updated = await service.entities.PaymentOrder.update(order.id, {
      paypal_order_id: id,
      paypal_card: true,
      instructions: `Montant à régler : ${order.amount} USD par carte bancaire (Visa, Mastercard, American Express) dans le formulaire sécurisé ci-dessous, opéré par PayPal. Votre compte est crédité automatiquement dès la confirmation du paiement.`,
    });
    return clientOrderView(updated);
  } catch (error) {
    await service.entities.PaymentOrder.update(order.id, { status: "cancelled", admin_note: "Paiement PayPal non initialisé" }).catch(() => null);
    const tx = asList(await service.entities.Transaction.filter({ reference: order.reference, created_by_id: order.created_by_id }));
    if (tx[0]) await service.entities.Transaction.update(tx[0].id, { status: "failed", note: "Paiement PayPal non initialisé" }).catch(() => null);
    throw error;
  }
}

// Loads the PayPal card form (public client id and environment).
export const getPaypalCardConfig = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async () => paypalPublicConfig());

// Called by the client when the PSP sends them back: re-reads the payment from PayUnit or captures it on PayPal.
export const checkMyPayunitOrder = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ orderId: z.string().min(1).max(64) }))
  .handler(async ({ data, context }) => {
    const db = context.getDb();
    const order = await db.asServiceRole.entities.PaymentOrder.get(data.orderId);
    if (order.created_by_id !== context.user.id) throw new Error("Opération introuvable.");
    const status = await confirmHostedOrder(db, order);
    return { status, reference: order.reference, amount: order.amount };
  });

export const createWithdrawalOrder = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      amount: z.number().min(1).max(250000),
      provider: PROVIDER,
      details: z.record(z.string(), z.string().max(200)).optional(),
      // Legacy single-field destination (older app versions).
      destination: z.string().min(4).max(200).optional(),
    })
  )
  .handler(async ({ data, context }) => {
    const db = context.getDb();
    const settings = await getPlatformSettings(db);
    const minWithdrawal = Number(settings?.min_withdrawal ?? MIN_WITHDRAWAL);
    if (data.amount < minWithdrawal) throw new Error(`Le retrait minimum est de ${minWithdrawal} USD.`);
    if (!WITHDRAWAL_PROVIDERS.includes(data.provider) || !isProviderEnabled(settings, data.provider)) {
      throw new Error("Ce moyen de paiement n'est pas disponible pour les retraits.");
    }
    // Where the client wants to receive the money: structured, validated details per payout method.
    const payout = data.details ? validatePayout(data.provider, data.details) : null;
    if (payout?.error) throw new Error(payout.error);
    if (!payout && !data.destination) throw new Error("Indiquez où vous souhaitez recevoir votre retrait.");
    const profile = await getProfile(db, context.user.id);
    if (!profile || profile.kyc_status !== "approved") {
      throw new Error("Votre vérification d'identité doit être validée avant tout retrait.");
    }
    if (profile.account_status && profile.account_status !== "active") {
      throw new Error("Votre compte est restreint. Contactez le support.");
    }
    const service = db.asServiceRole;
    const account = await loadAccount(service, context.user.id);
    if (account.account_type === "demo") throw new Error("Les fonds d'un compte démo ne sont pas retirables.");
    const state = bonusState(account);
    // Only the real account's positions tie up withdrawable funds (demo positions are virtual).
    const open = asList(await service.entities.Position.filter({ created_by_id: context.user.id, status: "open" }, { limit: 200 })).filter(
      (position) => !position.account_id || position.account_id === account.id
    );
    const usedMargin = round2(open.reduce((sum, p) => sum + requiredMargin(p.symbol, p.lots, p.entry_price), 0));
    // Floating losses are not withdrawable either (floating gains are only paid once the position is closed).
    const stored = await getStoredQuotes([...new Set(open.map((p) => p.symbol))]);
    const floatingLoss = round2(
      Math.max(0, -open.reduce((sum, p) => sum + positionPnl(p, exitFromQuote(p, stored[p.symbol], account.tier) ?? p.entry_price), 0))
    );
    const reserved = round2((state.locked ? state.bonus : 0) + usedMargin + floatingLoss);
    if (state.locked && data.amount > state.available) {
      throw new Error(
        `$${state.bonus.toFixed(2)} de bonus reste verrouillé : ${state.traded} / ${state.required} lot(s) négocié(s). Montant retirable : $${state.available.toFixed(2)}.`
      );
    }
    if (data.amount > round2(account.balance - reserved)) {
      throw new Error(
        usedMargin > 0
          ? `Solde disponible insuffisant : $${round2(usedMargin + floatingLoss).toFixed(2)} sont mobilisés par vos positions ouvertes (marge et pertes latentes).`
          : "Solde disponible insuffisant pour ce retrait."
      );
    }

    const reference = makeReference("WDR");
    // Atomic debit: refused if a concurrent operation already consumed the funds.
    const debited = await service.entities.TradingAccount.increment(account.id, "balance", -round2(data.amount), { min: reserved });
    const balance = debited.balance;
    const order = await db.entities.PaymentOrder.create({
      type: "withdrawal",
      provider: data.provider,
      amount: round2(data.amount),
      currency: "USD",
      status: "pending",
      reference,
      destination: payout?.summary ?? data.destination,
      payout_details: payout?.clean ?? null,
      client_name: profile.full_name,
      client_email: context.user.email,
    });
    // Remembered for the next withdrawal with the same method.
    if (payout) {
      await service.entities.ClientProfile.update(profile.id, {
        payout_methods: { ...(profile.payout_methods ?? {}), [data.provider]: payout.clean },
      }).catch(() => null);
    }
    await db.entities.Transaction.create({
      type: "withdrawal",
      amount: round2(data.amount),
      currency: "USD",
      method: providerLabel(data.provider),
      status: "pending",
      reference,
      note: "Retrait en cours de traitement",
    });
    await dispatchCrmEvent(db, "withdrawal.requested", {
      client_id: context.user.id,
      client: { email: context.user.email, name: profile.full_name },
      payment: { reference, amount: data.amount, provider: data.provider },
    });
    return { order, balance };
  });

export const markOrderPaid = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ orderId: z.string().min(1).max(64), externalRef: z.string().min(3).max(160) }))
  .handler(async ({ data, context }) => {
    const service = context.getDb().asServiceRole;
    const order = await service.entities.PaymentOrder.get(data.orderId);
    if (order.created_by_id !== context.user.id) throw new Error("Opération introuvable.");
    if (order.type !== "deposit" || order.status !== "pending") throw new Error("Cette demande ne peut plus être modifiée.");
    const ref = data.externalRef.trim().replace(/^0x/i, "");
    if (["usdt_trc20", "izichange_usdt"].includes(order.provider) && !/^[0-9a-fA-F]{64}$/.test(ref)) {
      throw new Error("Le hash d'une transaction TRON compte 64 caractères (chiffres et lettres a à f).");
    }
    // A payment reference (transaction hash, PayPal or PayUnit id) can back one deposit only.
    const reused = asList(await service.entities.PaymentOrder.filter({ external_ref: ref }, { limit: 5 })).filter(
      (other) => other.id !== order.id && ["awaiting_review", "completed"].includes(other.status)
    );
    if (reused.length) throw new Error("Cette référence de paiement a déjà été déclarée pour un autre dépôt.");
    const updated = await service.entities.PaymentOrder.update(
      order.id,
      { status: "awaiting_review", external_ref: ref, declared_at: new Date().toISOString() },
      { where: { status: "pending" } }
    );
    // USDT: verified on the TRON blockchain right away and credited when the exact amount arrived.
    if (["usdt_trc20", "izichange_usdt"].includes(order.provider)) {
      const status = await autoConfirmUsdt(context.getDb(), updated);
      return clientOrderView({ ...updated, status });
    }
    return clientOrderView(updated);
  });

export const cancelMyOrder = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ orderId: z.string().min(1).max(64) }))
  .handler(async ({ data, context }) => {
    const service = context.getDb().asServiceRole;
    const order = await service.entities.PaymentOrder.get(data.orderId);
    if (order.created_by_id !== context.user.id) throw new Error("Opération introuvable.");
    if (order.status !== "pending") throw new Error("Cette demande ne peut plus être annulée.");

    await service.entities.PaymentOrder.update(
      order.id,
      { status: "cancelled", admin_note: "Annulé par le client" },
      { where: { status: "pending" } }
    );
    const transactions = asList(await service.entities.Transaction.filter({ reference: order.reference, created_by_id: order.created_by_id }));
    if (transactions[0]) await service.entities.Transaction.update(transactions[0].id, { status: "failed", note: "Annulé par le client" });

    if (order.type === "withdrawal") {
      const account = await loadAccount(service, context.user.id);
      await service.entities.TradingAccount.increment(account.id, "balance", round2(order.amount));
    }
    return { cancelled: true };
  });