// Shared server-side helpers for client accounts and onboarding state.

export const round2 = (value) => Number(Number(value || 0).toFixed(2));

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);

export async function loadAccount(db, userId) {
  const rows = asList(
    await db.entities.TradingAccount.filter({ created_by_id: userId }, { sort: "created_date", limit: 5 })
  );
  if (rows[0]) return rows[0];
  // created_by_id is honoured by the service role only (a visitor store always owns what it creates).
  return db.entities.TradingAccount.create({
    created_by_id: userId,
    tier: "Prime",
    account_type: "real",
    currency: "USD",
    balance: 0,
    starting_balance: 0,
    leverage: 400,
  });
}

export async function getProfile(db, userId, { create = false } = {}) {
  const rows = asList(
    await db.entities.ClientProfile.filter({ created_by_id: userId }, { sort: "created_date", limit: 5 })
  );
  if (rows[0]) return rows[0];
  if (!create) return null;
  return db.entities.ClientProfile.create({
    created_by_id: userId,
    kyc_status: "not_started",
    onboarding_step: "profile",
    deposit_total: 0,
    questionnaire_completed: false,
    account_status: "active",
  });
}

export async function getDepositState(db, userId) {
  const orders = asList(
    await db.entities.PaymentOrder.filter({ created_by_id: userId, type: "deposit" }, { limit: 50 })
  );
  const completed = orders
    .filter((order) => order.status === "completed")
    .reduce((sum, order) => sum + (order.amount || 0), 0);
  const open = orders.some((order) => order.status === "pending" || order.status === "awaiting_review");
  return { completed: round2(completed), open };
}

export async function isFunded(db, userId) {
  const { completed, open } = await getDepositState(db, userId);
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