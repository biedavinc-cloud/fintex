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
  const required = Number(account.bonus_required_lots ?? 0);
  const bonus = Number(account.bonus_balance ?? 0);
  const traded = round2(Number(account.bonus_traded_lots ?? 0) + volume);

  const patch = { bonus_traded_lots: traded };
  if (bonus > 0 && required > 0 && traded >= required) {
    patch.bonus_balance = 0;
    patch.bonus_released_at = new Date().toISOString();
  }

  await service.entities.TradingAccount.update(account.id, patch);

  if (patch.bonus_released_at) {
    await notifyUser(service, userId, {
      title: "Bonus débloqué",
      message: `Volume requis atteint (${traded} lots). Votre bonus de $${bonus.toLocaleString("en-US")} est désormais retirable.`,
      category: "payment",
      severity: "success",
      link: "/gestion-fonds",
    });
  }

  return patch;
}