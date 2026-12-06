// Shared order execution core: used by instant orders (terminal) and by
// pending orders when their trigger price is reached.
import { getInstrument, requiredMargin } from "@/lib/instruments";
import { getProfile, isFunded, loadAccount } from "@/lib/clients.server";
import { dispatchCrmEvent } from "@/lib/crm.server";
import { notifyUser } from "@/lib/notify.server";

export async function placeMarketOrder(base44, user, data) {
  const instrument = getInstrument(data.symbol);
  if (!instrument) throw new Error("Instrument inconnu");

  const profile = await getProfile(base44, user.id);
  if (!profile || !profile.questionnaire_completed) {
    throw new Error("Complétez le questionnaire d'adéquation avant votre premier ordre.");
  }
  if (!(await isFunded(base44, user.id))) {
    throw new Error("Effectuez un dépôt pour activer votre compte.");
  }

  const account = await loadAccount(base44, user.id);
  const margin = requiredMargin(data.symbol, data.lots, data.price);
  if (margin > account.balance) throw new Error("Marge libre insuffisante pour ce volume");

  const position = await base44.entities.Position.create({
    symbol: instrument.symbol,
    name: instrument.name,
    side: data.side,
    lots: data.lots,
    entry_price: data.price,
    stop_loss: data.stop_loss,
    take_profit: data.take_profit,
    status: "open",
    opened_at: new Date().toISOString(),
    account_tier: account.tier,
  });

  if (!profile.first_trade_at) {
    await base44.entities.ClientProfile.update(profile.id, { first_trade_at: new Date().toISOString() });
    await dispatchCrmEvent(base44, "trade.first", {
      client: { email: user.email, name: profile.full_name, country: profile.country },
      trade: { symbol: instrument.symbol, side: data.side, lots: data.lots, price: data.price },
    });
  }

  if (user.notify_on_open ?? user.data?.notify_on_open) {
    await notifyUser(base44, user.id, {
      title: "Position ouverte",
      message: `${data.side === "buy" ? "Achat" : "Vente"} ${data.lots} lot(s) ${instrument.symbol} à ${data.price}.`,
      category: "trade",
      severity: "info",
      link: `/details-position?id=${position.id}`,
    });
  }

  return position;
}