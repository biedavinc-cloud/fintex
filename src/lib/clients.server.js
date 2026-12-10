// Shared server-side helpers for client accounts and onboarding state.

export const round2 = (value) => Number(Number(value || 0).toFixed(2));

const asList = (result) =>
  Array.isArray(result) ? result : (result?.items ?? []);

// One profile and one trading account per client (unique indexes): when two requests create it at the same
// time, the loser re-reads the winner's record instead of failing.
async function createOnce(create, reread) {
  try {
    return await create();
  } catch (error) {
    if (error?.code === "23505") {
      const existing = await reread();
      if (existing) return existing;
    }
    throw error;
  }
}

export async function loadAccount(db, userId) {
  const rows = asList(
    await db.entities.TradingAccount.filter(
      { created_by_id: userId },
      { sort: "created_date", limit: 5 },
    ),
  );
  if (rows[0]) return rows[0];
  // created_by_id is honoured by the service role only (a visitor store always owns what it creates).
  return createOnce(
    () =>
      db.entities.TradingAccount.create({
        created_by_id: userId,
        tier: "Prime",
        account_type: "real",
        currency: "USD",
        balance: 0,
        starting_balance: 0,
        leverage: 400,
      }),
    async () =>
      asList(
        await db.entities.TradingAccount.filter(
          { created_by_id: userId },
          { limit: 1 },
        ),
      )[0],
  );
}

export async function getProfile(db, userId, { create = false } = {}) {
  const rows = asList(
    await db.entities.ClientProfile.filter(
      { created_by_id: userId },
      { sort: "created_date", limit: 5 },
    ),
  );
  if (rows[0]) return rows[0];
  if (!create) return null;
  return createOnce(
    () =>
      db.entities.ClientProfile.create({
        created_by_id: userId,
        kyc_status: "not_started",
        onboarding_step: "profile",
        deposit_total: 0,
        questionnaire_completed: false,
        account_status: "active",
      }),
    async () =>
      asList(
        await db.entities.ClientProfile.filter(
          { created_by_id: userId },
          { limit: 1 },
        ),
      )[0],
  );
}

export async function getDepositState(db, userId) {
  const orders = asList(
    await db.entities.PaymentOrder.filter(
      { created_by_id: userId, type: "deposit" },
      { limit: 50 },
    ),
  );
  const completed = orders
    .filter((order) => order.status === "completed")
    .reduce((sum, order) => sum + Number(order.credited_amount ?? order.amount ?? 0), 0);
  const open = orders.some(
    (order) => order.status === "pending" || order.status === "awaiting_review",
  );
  return { completed: round2(completed), open };
}

// Trading needs money actually on the account: a credited deposit, or a balance credited by the desk
// (demo accounts included). A deposit request that is still pending does not count.
export async function isFunded(db, userId) {
  const [{ completed }, account] = await Promise.all([getDepositState(db, userId), loadAccount(db, userId)]);
  return completed > 0 || Number(account?.balance ?? 0) > 0;
}

export function computeNextStep(profile, funded) {
  if (!profile) return "profile";
  if (
    !profile.full_name ||
    !profile.country ||
    !profile.phone ||
    !profile.date_of_birth
  )
    return "profile";
  // KYC can be postponed (kyc_skipped_at): it is then required before the first withdrawal only.
  if ((profile.kyc_status === "not_started" || profile.kyc_status === "rejected") && !profile.kyc_skipped_at) return "kyc";
  if (!profile.questionnaire_completed) return "questionnaire";
  // The deposit is optional to finish the file (the client can fund later), but required to trade.
  if (!funded) return "deposit";
  return "complete";
}
