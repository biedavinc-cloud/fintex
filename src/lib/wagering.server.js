// Server-side bonus volume accounting. Called whenever a position closes so the
// wagering requirement of a credited bonus can be released.
import { loadAccount, round2 } from "@/lib/clients.server";
import { notifyUser } from "@/lib/notify.server";

export async function registerTradedVolume(service, userId, lots) {
  const volume = Number(lots || 0);
  if (!(volume > 0)) return null;

  const account = await loadAccount(service, userId);
  // Demo volume never releases a real bonus.
  if (account.account_type === "demo") return null;

  const updated = await service.entities.TradingAccount.increment(account.id, "bonus_traded_lots", volume);
  const required = Number(updated.bonus_required_lots ?? 0);
  const bonus = Number(updated.bonus_balance ?? 0);
  const traded = round2(updated.bonus_traded_lots);
  if (!(bonus > 0 && required > 0 && traded >= required)) return { bonus_traded_lots: traded };

  try {
    await service.entities.TradingAccount.update(
      account.id,
      { bonus_balance: 0, bonus_released_at: new Date().toISOString() },
      { where: { bonus_balance: updated.bonus_balance } }
    );
  } catch {
    return { bonus_traded_lots: traded }; // released concurrently
  }

  await notifyUser(service, userId, {
    title: "Bonus débloqué",
    message: `Volume requis atteint (${traded} lots). Votre bonus de $${bonus.toLocaleString("en-US")} est désormais retirable.`,
    category: "payment",
    severity: "success",
    link: "/gestion-fonds",
  });
  return { bonus_traded_lots: traded, bonus_balance: 0 };
}
