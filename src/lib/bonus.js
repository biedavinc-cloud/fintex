// Bonus rules configured by the desk (admin > Paramètres).
export function computeBonus(settings, amount, isFirstDeposit) {
  if (!settings?.welcome_bonus_enabled) return 0;

  const rule = settings.bonus_rule === "every_deposit" ? "every_deposit" : "first_deposit";
  if (rule === "first_deposit" && !isFirstDeposit) return 0;

  const minDeposit = Number(settings.bonus_min_deposit ?? 0);
  if (Number(amount) < minDeposit) return 0;

  const type = settings.bonus_type === "fixed" ? "fixed" : "percent";
  const raw =
    type === "fixed"
      ? Number(settings.bonus_fixed ?? 0)
      : (Number(amount) * Number(settings.welcome_bonus_percent ?? 0)) / 100;

  const cap = Number(settings.bonus_max ?? 0);
  const bonus = cap > 0 ? Math.min(raw, cap) : raw;
  return Math.round(Math.max(bonus, 0) * 100) / 100;
}

export function bonusLabel(settings) {
  if (!settings?.welcome_bonus_enabled) return "";
  const type = settings.bonus_type === "fixed" ? "fixed" : "percent";
  const head =
    type === "fixed"
      ? `$${Number(settings.bonus_fixed ?? 0).toLocaleString("en-US")}`
      : `${Number(settings.welcome_bonus_percent ?? 0)} %`;

  const trigger =
    settings.bonus_rule === "every_deposit" ? "sur chaque dépôt" : "sur le premier dépôt";
  const min = Number(settings.bonus_min_deposit ?? 0);
  const cap = Number(settings.bonus_max ?? 0);

  const parts = [head, trigger];
  if (min > 0) parts.push(`dès $${min.toLocaleString("en-US")}`);
  if (cap > 0) parts.push(`plafonné à $${cap.toLocaleString("en-US")}`);
  return parts.join(" ");
}