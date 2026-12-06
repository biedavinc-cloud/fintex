// Bonus wagering rules shared by the client UI and the server.
// A bonus is credited to the balance but stays locked until the client has traded
// the required volume. Volume is measured in lots closed.

export const DEFAULT_WAGERING_MULTIPLIER = 1;

const round2 = (value) => Math.round(Number(value || 0) * 100) / 100;

// Lots to trade before a bonus of `bonus` USD becomes withdrawable.
export function requiredLotsForBonus(bonus, settings) {
  const amount = Number(bonus || 0);
  if (amount <= 0) return 0;
  const multiplier = Number(settings?.bonus_wagering_multiplier ?? DEFAULT_WAGERING_MULTIPLIER);
  const minVolume = Number(settings?.bonus_min_volume ?? 0);
  const fromBonus = (amount / 100) * Math.max(multiplier, 0);
  return round2(Math.max(fromBonus, minVolume));
}

export function bonusState(account) {
  const bonus = round2(account?.bonus_balance ?? 0);
  const required = round2(account?.bonus_required_lots ?? 0);
  const traded = round2(account?.bonus_traded_lots ?? 0);
  const remaining = round2(Math.max(required - traded, 0));
  const locked = bonus > 0 && remaining > 0;
  const balance = round2(account?.balance ?? 0);
  return {
    bonus,
    required,
    traded,
    remaining,
    locked,
    available: round2(balance - (locked ? bonus : 0)),
    progress: required > 0 ? Math.min(traded / required, 1) : 1,
  };
}

export function wageringLabel(settings) {
  const multiplier = Number(settings?.bonus_wagering_multiplier ?? DEFAULT_WAGERING_MULTIPLIER);
  const minVolume = Number(settings?.bonus_min_volume ?? 0);
  const parts = [`${multiplier} lot(s) par 100 $ de bonus`];
  if (minVolume > 0) parts.push(`minimum ${minVolume} lot(s)`);
  return parts.join(" · ");
}