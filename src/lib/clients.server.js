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

// Every client has a real account and, on request, a demo account (one of each: unique index on
// created_by_id + account_type). Money flows (deposits, withdrawals, bonus, protection) always use the real
// account; trading uses the account the client has switched to (cookie fx_account).
export const DEMO_BALANCE = 10000;
export const ACCOUNT_COOKIE = "fx_account";
export const ACCOUNT_KINDS = ["real", "demo"];

export function readAccountKind(request) {
  const match = /(?:^|;\s*)fx_account=(real|demo)/.exec(request?.headers?.get("cookie") ?? "");
  return match ? match[1] : "real";
}

export async function activeAccountKind() {
  try {
    const { getRequest } = await import("@tanstack/react-start/server");
    return readAccountKind(getRequest());
  } catch {
    return "real";
  }
}

export async function loadAccount(db, userId, kind = "real") {
  const type = kind === "demo" ? "demo" : "real";
  const service = db.asServiceRole ?? db;
  const rows = asList(
    await db.entities.TradingAccount.filter(
      { created_by_id: userId, account_type: type },
      { sort: "created_date", limit: 1 },
    ),
  );
  if (rows[0]) return rows[0];
  // created_by_id is honoured by the service role only (a visitor store always owns what it creates).
  const demo = type === "demo";
  const created = await createOnce(
    () =>
      service.entities.TradingAccount.create({
        created_by_id: userId,
        tier: "Prime",
        account_type: type,
        currency: "USD",
        balance: demo ? DEMO_BALANCE : 0,
        starting_balance: demo ? DEMO_BALANCE : 0,
        leverage: 400,
      }),
    async () =>
      asList(
        await service.entities.TradingAccount.filter(
          { created_by_id: userId, account_type: type },
          { limit: 1 },
        ),
      )[0],
  );
  if (demo && created && Date.now() - Date.parse(created.created_date) < 60_000) {
    await service.entities.Transaction.create({
      created_by_id: userId,
      account_id: created.id,
      type: "adjustment",
      amount: DEMO_BALANCE,
      currency: "USD",
      method: "Compte démo",
      status: "completed",
      reference: `DEMO-${created.id.slice(0, 8).toUpperCase()}`,
      note: "Solde virtuel d'entraînement",
    }).catch(() => null);
    await import("@/lib/crm.server")
      .then(({ dispatchCrmEvent }) =>
        dispatchCrmEvent(null, "account.created", { client_id: userId, account: { id: created.id, type: "demo", balance: DEMO_BALANCE, currency: "USD" } })
      )
      .catch(() => null);
  }
  return created;
}

// The account the client is currently trading on.
export async function loadActiveAccount(db, userId) {
  return loadAccount(db, userId, await activeAccountKind());
}

// The account a position, pending order, bot or transaction belongs to (records without account_id predate
// demo accounts and belong to the real account).
export async function accountForRecord(service, record) {
  if (record?.account_id) {
    try {
      return await service.entities.TradingAccount.get(record.account_id);
    } catch {
      /* account removed: fall back to the real account */
    }
  }
  return loadAccount(service, record.created_by_id ?? record.user_id, "real");
}

export const isDemo = (account) => account?.account_type === "demo";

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
export async function isFunded(db, userId, account = null) {
  if (account && isDemo(account)) return Number(account.balance ?? 0) > 0;
  const [{ completed }, real] = await Promise.all([getDepositState(db, userId), account ?? loadAccount(db, userId)]);
  return completed > 0 || Number(real?.balance ?? 0) > 0;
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
