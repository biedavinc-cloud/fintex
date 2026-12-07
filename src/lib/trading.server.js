// Shared order execution core: instant orders (terminal), pending orders reaching their trigger,
// stop-loss / take-profit closes (browser engine and the scheduled sweep). Prices always come from the
// server-side feed (src/lib/market.js), never from the caller.
import { getInstrument, positionPnl, requiredMargin } from "@/lib/instruments";
import { exitFromQuote, fillFromQuote } from "@/lib/market";
import { commissionPerLot } from "@/lib/pricing";
import { getLiveQuote, getStoredQuotes } from "@/lib/market-data.server";
import { getProfile, isFunded, loadAccount, round2 } from "@/lib/clients.server";
import { dispatchCrmEvent } from "@/lib/crm.server";
import { notifyUser } from "@/lib/notify.server";
import { registerTradedVolume } from "@/lib/wagering.server";

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);

// Commission or swap debited from (or, for a negative swap, credited to) the balance, with its transaction line.
export async function chargeCost(service, accountId, userId, amount, type, position, label) {
  const value = round2(amount);
  if (!value) return null;
  const account = await service.entities.TradingAccount.increment(accountId, "balance", -value);
  await service.entities.Transaction.create({
    created_by_id: userId,
    type,
    amount: -value,
    currency: "USD",
    method: position.symbol,
    status: "completed",
    reference: `${type === "swap" ? "SWP" : "COM"}-${position.id.slice(0, 8).toUpperCase()}`,
    note: `${label} · ${position.lots} lot(s) ${position.symbol}`,
  });
  return account;
}

export async function placeMarketOrder(db, user, data) {
  const instrument = getInstrument(data.symbol);
  if (!instrument) throw new Error("Instrument inconnu");

  const profile = await getProfile(db, user.id);
  if (!profile || !profile.questionnaire_completed) {
    throw new Error("Complétez le questionnaire d'adéquation avant votre premier ordre.");
  }
  if (profile.account_status && profile.account_status !== "active") {
    throw new Error("Votre compte est restreint. Contactez le support.");
  }
  if (!(await isFunded(db, user.id))) {
    throw new Error("Déposez des fonds pour commencer à trader : votre dépôt doit être crédité avant votre premier ordre.");
  }

  const account = await loadAccount(db, user.id);
  // Live market quote; refused when the market is closed or the feed is stale.
  const quote = await getLiveQuote(instrument.symbol);
  const price = fillFromQuote(instrument.symbol, data.side, quote, account.tier);

  // Margin check against free margin: balance + floating P&L − margin already used by open positions.
  const open = asList(await db.entities.Position.filter({ created_by_id: user.id, status: "open" }, { limit: 200 }));
  const stored = await getStoredQuotes([...new Set(open.map((position) => position.symbol))]);
  const floating = open.reduce(
    (sum, position) => sum + positionPnl(position, exitFromQuote(position, stored[position.symbol], account.tier) ?? position.entry_price),
    0
  );
  const used = open.reduce((sum, position) => sum + requiredMargin(position.symbol, position.lots, position.entry_price), 0);
  const freeMargin = Number(account.balance || 0) + floating - used;
  const margin = requiredMargin(instrument.symbol, data.lots, price);
  const commission = round2(commissionPerLot(account.tier) * data.lots);
  if (margin + commission > freeMargin) throw new Error("Marge libre insuffisante pour ce volume");

  if (data.stop_loss && (data.side === "buy" ? data.stop_loss >= price : data.stop_loss <= price)) {
    throw new Error("Le stop-loss doit être du côté perdant du prix d'exécution.");
  }
  if (data.take_profit && (data.side === "buy" ? data.take_profit <= price : data.take_profit >= price)) {
    throw new Error("Le take-profit doit être du côté gagnant du prix d'exécution.");
  }

  const position = await db.entities.Position.create({
    created_by_id: user.id,
    symbol: instrument.symbol,
    name: instrument.name,
    side: data.side,
    lots: data.lots,
    entry_price: price,
    stop_loss: data.stop_loss ?? null,
    take_profit: data.take_profit ?? null,
    status: "open",
    opened_at: new Date().toISOString(),
    account_tier: account.tier,
    commission: commission * 2,
    swap: 0,
    // Set by the bot engine only (never from a client request).
    ...(data.extra ? { bot_id: data.extra.bot_id ?? null, copy_of: data.extra.copy_of ?? null, source: data.extra.source ?? null } : {}),
  });
  if (commission > 0) await chargeCost(db.asServiceRole ?? db, account.id, user.id, commission, "commission", position, "Commission d'ouverture");

  if (!profile.first_trade_at) {
    await db.entities.ClientProfile.update(profile.id, { first_trade_at: new Date().toISOString() });
    await dispatchCrmEvent(db, "trade.first", {
      client: { email: user.email, name: profile.full_name, country: profile.country },
      trade: { symbol: instrument.symbol, side: data.side, lots: data.lots, price },
    });
  }

  if (user.notify_on_open) {
    await notifyUser(db, user.id, {
      title: "Position ouverte",
      message: `${data.side === "buy" ? "Achat" : "Vente"} ${data.lots} lot(s) ${instrument.symbol} à ${price}.`,
      category: "trade",
      severity: "info",
      link: `/details-position?id=${position.id}`,
    });
  }

  return position;
}

// Closes an open position at the server price. `service` must be the service store; the caller has already
// checked that the actor may close this position. The status flip is conditional, so a position can only be
// settled once even if two closes race.
// `price` overrides the market quote (desk close at a negotiated level).
export async function settlePosition(service, position, { reason = "manual", notify = null, price: override = null } = {}) {
  if (position.status !== "open") throw new Error("Cette position est déjà clôturée.");
  const account = await loadAccount(service, position.created_by_id);
  // A client or the risk engine closes at the live quote (refused while the market is closed);
  // the desk may close at a negotiated price.
  const price = override ?? exitFromQuote(position, await getLiveQuote(position.symbol), account.tier);
  const pnl = round2(positionPnl(position, price));

  const closed = await service.entities.Position.update(
    position.id,
    { status: "closed", close_price: price, pnl, close_reason: reason, closed_at: new Date().toISOString() },
    { where: { status: "open" } }
  );

  let updatedAccount = await service.entities.TradingAccount.increment(account.id, "balance", pnl);
  await registerTradedVolume(service, position.created_by_id, position.lots);
  const closingCommission = round2(Number(position.commission ?? 0) / 2);
  if (closingCommission > 0) {
    updatedAccount =
      (await chargeCost(service, account.id, position.created_by_id, closingCommission, "commission", position, "Commission de clôture")) ??
      updatedAccount;
  }

  await service.entities.Transaction.create({
    created_by_id: position.created_by_id,
    type: "trade",
    amount: pnl,
    currency: "USD",
    method: position.symbol,
    status: "completed",
    reference: `TRD-${position.id.slice(0, 8).toUpperCase()}`,
    note: `${position.side === "buy" ? "Achat" : "Vente"} ${position.lots} lot(s) ${position.symbol} clôturé${
      reason === "stop_loss"
        ? " (stop-loss)"
        : reason === "take_profit"
          ? " (take-profit)"
          : reason === "stop_out"
            ? " (stop-out)"
            : reason === "bot"
              ? " par le bot"
            : reason === "admin"
              ? " par le desk"
              : ""
    }`,
  });

  // Negative balance protection: a client can never owe money, the balance is brought back to zero.
  if (Number(updatedAccount.balance) < 0) {
    const deficit = round2(-Number(updatedAccount.balance));
    updatedAccount = await service.entities.TradingAccount.increment(account.id, "balance", deficit);
    await service.entities.Transaction.create({
      created_by_id: position.created_by_id,
      type: "adjustment",
      amount: deficit,
      currency: "USD",
      method: "Protection solde négatif",
      status: "completed",
      reference: `NBP-${position.id.slice(0, 8).toUpperCase()}`,
      note: "Solde négatif remis à zéro (protection contre le solde négatif)",
    });
  }

  if (position.bot_id) {
    const { onBotTradeClosed } = await import("@/lib/automation.server");
    await onBotTradeClosed(service, position, pnl).catch((error) => console.error("bot_trade_closed", position.id, error?.message ?? error));
  }

  if (notify) await notifyUser(service, position.created_by_id, notify({ pnl, price }));
  return { pnl, price, balance: updatedAccount.balance, position: closed };
}
