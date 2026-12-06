// Shared server-side helpers for client accounts and onboarding state.

export const round2 = (value) => Number(Number(value || 0).toFixed(2));

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);

export async function loadAccount(base44, userId) {
  const rows = asList(
    await base44.entities.TradingAccount.filter({ created_by_id: userId }, { sort: "created_date", limit: 5 })
  );
  if (rows[0]) return rows[0];
  return base44.entities.TradingAccount.create({
    tier: "Prime",
    currency: "USD",
    balance: 0,
    starting_balance: 0,
    leverage: 400,
  });
}

export async function getProfile(base44, userId, { create = false } = {}) {
  const rows = asList(
    await base44.entities.ClientProfile.filter({ created_by_id: userId }, { sort: "created_date", limit: 5 })
  );
  if (rows[0]) return rows[0];
  if (!create) return null;
  return base44.entities.ClientProfile.create({
    kyc_status: "not_started",
    onboarding_step: "profile",
    deposit_total: 0,
    questionnaire_completed: false,
    account_status: "active",
  });
}

export async function getDepositState(base44, userId) {
  const orders = asList(
    await base44.entities.PaymentOrder.filter({ created_by_id: userId, type: "deposit" }, { limit: 50 })
  );
  const completed = orders
    .filter((order) => order.status === "completed")
    .reduce((sum, order) => sum + (order.amount || 0), 0);
  const open = orders.some((order) => order.status === "pending" || order.status === "awaiting_review");
  return { completed: round2(completed), open };
}

export async function isFunded(base44, userId) {
  const { completed, open } = await getDepositState(base44, userId);
  return completed >= 10 || open;
}

export function computeNextStep(profile, funded) {
  if (!profile) return "profile";
  if (!profile.full_name || !profile.country || !profile.phone || !profile.date_of_birth) return "profile";
  if (profile.kyc_status === "not_started" || profile.kyc_status === "rejected") return "kyc";
  if (!funded) return "deposit";
  if (!profile.questionnaire_completed) return "questionnaire";
  return "complete";
}