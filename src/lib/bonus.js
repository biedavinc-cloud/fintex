// Bonus rules configured by the desk (admin > Paramètres). The welcome bonus can differ by payment method:
// crypto deposits (USDT) get `welcome_bonus_crypto_percent`, every other method `welcome_bonus_percent`.
export const CRYPTO_PROVIDERS = ["usdt_trc20", "izichange_usdt", "cpay"];
export const isCryptoProvider = (provider) => CRYPTO_PROVIDERS.includes(provider);
export const DEFAULT_BONUS_PERCENT = 20;
export const DEFAULT_CRYPTO_BONUS_PERCENT = 50;

export function bonusPercent(settings, provider) {
  const crypto = Number(settings?.welcome_bonus_crypto_percent ?? DEFAULT_CRYPTO_BONUS_PERCENT);
  const other = Number(settings?.welcome_bonus_percent ?? DEFAULT_BONUS_PERCENT);
  return isCryptoProvider(provider) ? crypto : other;
}

export function computeBonus(settings, amount, isFirstDeposit, provider = null) {
  if (!settings?.welcome_bonus_enabled) return 0;

  const rule = settings.bonus_rule === "every_deposit" ? "every_deposit" : "first_deposit";
  if (rule === "first_deposit" && !isFirstDeposit) return 0;

  const minDeposit = Number(settings.bonus_min_deposit ?? 0);
  if (Number(amount) < minDeposit) return 0;

  const type = settings.bonus_type === "fixed" ? "fixed" : "percent";
  const raw =
    type === "fixed"
      ? Number(settings.bonus_fixed ?? 0)
      : (Number(amount) * bonusPercent(settings, provider)) / 100;

  const cap = Number(settings.bonus_max ?? 0);
  const bonus = cap > 0 ? Math.min(raw, cap) : raw;
  return Math.round(Math.max(bonus, 0) * 100) / 100;
}

export function bonusLabel(settings, provider = null) {
  if (!settings?.welcome_bonus_enabled) return "";
  const type = settings.bonus_type === "fixed" ? "fixed" : "percent";
  const head =
    type === "fixed"
      ? `$${Number(settings.bonus_fixed ?? 0).toLocaleString("en-US")}`
      : provider
        ? `${bonusPercent(settings, provider)} %`
        : `${bonusPercent(settings, "usdt_trc20")} % en crypto, ${bonusPercent(settings, "payunit")} % par les autres moyens`;

  const trigger =
    settings.bonus_rule === "every_deposit" ? "sur chaque dépôt" : "sur le premier dépôt";
  const min = Number(settings.bonus_min_deposit ?? 0);
  const cap = Number(settings.bonus_max ?? 0);

  const parts = [head, trigger];
  if (min > 0) parts.push(`dès $${min.toLocaleString("en-US")}`);
  if (cap > 0) parts.push(`plafonné à $${cap.toLocaleString("en-US")}`);
  return parts.join(" ");
}