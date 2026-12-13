// Trading bots and protected trades: client actions and back-office settings. Every write goes through these
// functions (the Bot and Protection records cannot be written from the browser).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { BOT_TIMEFRAMES, BOT_TYPES, normalizeAutomation } from "@/lib/automation";

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

async function server() {
  const [automation, clients, crm, db] = await Promise.all([
    import("@/lib/automation.server"),
    import("@/lib/clients.server"),
    import("@/lib/crm.server"),
    import("@/lib/db.server"),
  ]);
  return { ...automation, ...clients, ...crm, ...db };
}

function assertStaff(context, roles = null) {
  if (context.user?.role !== "admin") throw fail("Accès réservé aux administrateurs", 403);
  const staffRole = context.user.staff_role ?? "admin";
  if (roles && staffRole !== "super_admin" && !roles.includes(staffRole)) throw fail("Votre rôle ne permet pas cette action", 403);
}

const botView = (bot) => ({
  id: bot.id,
  kind: bot.kind,
  name: bot.name,
  strategy_id: bot.strategy_id ?? null,
  master_id: bot.master_id ?? null,
  params: bot.params ?? null,
  allocation: bot.allocation,
  status: bot.status,
  started_at: bot.started_at,
  stopped_at: bot.stopped_at ?? null,
  stop_reason: bot.stop_reason ?? null,
  realized: Number(bot.realized ?? 0),
  trades: Number(bot.trades ?? 0),
  wins: Number(bot.wins ?? 0),
  fees_paid: Number(bot.fees_paid ?? 0),
});

// Real track record of each catalogue strategy and copy master (no simulated figures).
async function trackRecords(service, rules) {
  const bots = asList(await service.entities.Bot.list("-created_date", 1000));
  const strategies = {};
  for (const strategy of rules.strategies) {
    const mine = bots.filter((bot) => bot.kind === "strategy" && bot.strategy_id === strategy.id);
    const trades = mine.reduce((sum, bot) => sum + Number(bot.trades ?? 0), 0);
    const wins = mine.reduce((sum, bot) => sum + Number(bot.wins ?? 0), 0);
    const allocated = mine.reduce((sum, bot) => sum + Number(bot.allocation ?? 0), 0);
    const realized = mine.reduce((sum, bot) => sum + Number(bot.realized ?? 0), 0);
    strategies[strategy.id] = {
      users: mine.filter((bot) => bot.status === "active").length,
      trades,
      win_rate: trades ? Math.round((wins / trades) * 100) : null,
      return_pct: allocated ? Math.round((realized / allocated) * 1000) / 10 : null,
    };
  }
  const masters = {};
  const since = Date.now() - 30 * 86_400_000;
  for (const master of rules.masters) {
    const closed = asList(await service.entities.Position.filter({ created_by_id: master.user_id, status: "closed" }, { limit: 500 })).filter(
      (position) => Date.parse(position.closed_at ?? position.updated_date) >= since && position.account_type !== "demo"
    );
    const account = await service.entities.TradingAccount.filter({ created_by_id: master.user_id }, { limit: 1 });
    const balance = Number(asList(account)[0]?.balance ?? 0);
    const pnl = closed.reduce((sum, position) => sum + Number(position.pnl ?? 0), 0);
    masters[master.user_id] = {
      trades_30d: closed.length,
      win_rate: closed.length ? Math.round((closed.filter((position) => position.pnl > 0).length / closed.length) * 100) : null,
      return_30d: balance - pnl > 0 ? Math.round((pnl / (balance - pnl)) * 1000) / 10 : null,
      followers: bots.filter((bot) => bot.kind === "copy" && bot.master_id === master.user_id && bot.status === "active").length,
    };
  }
  return { strategies, masters };
}

export const getAutomationOverview = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const s = await server();
    const db = context.getDb();
    const service = db.asServiceRole;
    const { bots: rules, protection } = await s.getAutomation(db);
    const [account, deposits, myBots, protections, records] = await Promise.all([
      s.loadActiveAccount(service, context.user.id),
      s.getDepositState(service, context.user.id),
      service.entities.Bot.filter({ created_by_id: context.user.id }, { sort: "-created_date", limit: 50 }),
      service.entities.Protection.filter({ created_by_id: context.user.id }, { sort: "-created_date", limit: 5 }),
      trackRecords(service, rules),
    ]);
    return {
      rules: {
        enabled: rules.enabled,
        min_deposit: rules.min_deposit,
        performance_fee_pct: rules.performance_fee_pct,
        max_risk_pct: rules.max_risk_pct,
        max_positions: rules.max_positions,
        max_drawdown_pct: rules.max_drawdown_pct,
        allowed_symbols: rules.allowed_symbols,
        strategies: rules.strategies.filter((item) => item.enabled),
        masters: rules.masters.filter((item) => item.enabled).map(({ user_id, name, description }) => ({ id: user_id, name, description })),
      },
      protection,
      records,
      account: { balance: Number(account.balance ?? 0), account_type: account.account_type ?? "real" },
      deposits: deposits.completed,
      first_deposit_done: deposits.completed > 0,
      bots: asList(myBots)
        .filter((bot) => (bot.account_id ? bot.account_id === account.id : account.account_type !== "demo"))
        .map(botView),
      protections: asList(protections),
    };
  });

const CUSTOM = z.object({
  type: z.enum(Object.keys(BOT_TYPES)),
  timeframe: z.enum(BOT_TIMEFRAMES),
  symbols: z.array(z.string().max(20)).min(1).max(5),
  risk_pct: z.number().min(0.1).max(10),
  sl_atr: z.number().min(0.3).max(10),
  tp_atr: z.number().min(0.3).max(20),
  fast: z.number().int().min(2).max(200),
  slow: z.number().int().min(3).max(400),
  hours: z.object({ from: z.number().int().min(0).max(23), to: z.number().int().min(0).max(24) }).nullable().optional(),
  max_trades_day: z.number().int().min(0).max(50).optional(),
});

export const startBot = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      kind: z.enum(["strategy", "copy", "custom"]),
      strategy_id: z.string().max(30).optional(),
      master_id: z.string().max(64).optional(),
      params: CUSTOM.optional(),
      allocation: z.number().min(10).max(10_000_000),
      accept_risks: z.literal(true),
    })
  )
  .handler(async ({ data, context }) => {
    const s = await server();
    const db = context.getDb();
    const service = db.asServiceRole;
    const { bots: rules } = await s.getAutomation(db);
    if (!rules.enabled) throw fail("Les bots de trading sont momentanément indisponibles.");
    const profile = await s.getProfile(db, context.user.id);
    const account = await s.loadActiveAccount(service, context.user.id);
    if (account.account_type !== "demo" && !profile?.questionnaire_completed) {
      throw fail("Répondez au questionnaire d'adéquation avant d'activer un bot.");
    }
    const { completed } = await s.getDepositState(service, context.user.id);
    if (account.account_type !== "demo" && completed < rules.min_deposit) {
      throw fail(`Les bots sont disponibles à partir de ${rules.min_deposit} USD de dépôts crédités.`);
    }
    if (data.allocation > Number(account.balance ?? 0)) throw fail("L'allocation dépasse le solde de votre compte.");

    let name;
    let patch = {};
    if (data.kind === "strategy") {
      const strategy = rules.strategies.find((item) => item.id === data.strategy_id && item.enabled);
      if (!strategy) throw fail("Stratégie introuvable.");
      name = `Bot ${strategy.name}`;
      patch = { strategy_id: strategy.id };
    } else if (data.kind === "copy") {
      const master = rules.masters.find((item) => item.user_id === data.master_id && item.enabled);
      if (!master) throw fail("Trader introuvable.");
      if (master.user_id === context.user.id) throw fail("Vous ne pouvez pas vous copier vous-même.");
      name = `Copie de ${master.name}`;
      patch = { master_id: master.user_id };
    } else {
      if (!data.params) throw fail("Paramètres du bot manquants.");
      const symbols = data.params.symbols.filter((symbol) => rules.allowed_symbols.includes(symbol));
      if (!symbols.length) throw fail("Choisissez au moins un instrument autorisé.");
      if (data.params.fast >= data.params.slow) throw fail("La période rapide doit être inférieure à la période lente.");
      name = "Mon bot";
      patch = { params: { ...data.params, symbols, risk_pct: Math.min(data.params.risk_pct, rules.max_risk_pct) } };
    }

    const active = asList(await service.entities.Bot.filter({ created_by_id: context.user.id, status: "active" }));
    if (active.length >= 3) throw fail("Trois bots actifs au maximum : mettez-en un en pause d'abord.");
    const bot = await service.entities.Bot.create({
      created_by_id: context.user.id,
      account_id: account.id,
      kind: data.kind,
      name,
      ...patch,
      allocation: Math.round(data.allocation * 100) / 100,
      status: "active",
      started_at: new Date().toISOString(),
      realized: 0,
      high_water: 0,
      trades: 0,
      wins: 0,
      accepted_risks_at: new Date().toISOString(),
    });
    await s.audit(context.user, "bot.start", bot.id, { kind: data.kind, allocation: data.allocation });
    return botView(bot);
  });

export const setBotStatus = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().min(1).max(64), status: z.enum(["active", "paused", "stopped"]) }))
  .handler(async ({ data, context }) => {
    const s = await server();
    const service = context.getDb().asServiceRole;
    const bot = await service.entities.Bot.get(data.id).catch(() => null);
    if (!bot || bot.created_by_id !== context.user.id) throw fail("Bot introuvable.", 404);
    if (bot.status === "stopped") throw fail("Ce bot est arrêté : créez-en un nouveau.");
    if (data.status === "stopped") {
      await s.stopBot(service, bot, "client", null);
      return { status: "stopped" };
    }
    // Paused: the bot no longer opens trades; its open positions keep their stop-loss / take-profit.
    const updated = await service.entities.Bot.update(bot.id, { status: data.status });
    return { status: updated.status };
  });

export const endProtectionEarly = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().min(1).max(64) }))
  .handler(async ({ data, context }) => {
    const s = await server();
    const service = context.getDb().asServiceRole;
    const protection = await service.entities.Protection.get(data.id).catch(() => null);
    if (!protection || protection.created_by_id !== context.user.id) throw fail("Protection introuvable.", 404);
    if (protection.status !== "active") throw fail("Cette protection est déjà terminée.");
    return s.settleProtection(service, protection, { early: true });
  });

// ---- Back-office ------------------------------------------------------------------------------------------

export const adminGetAutomation = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    assertStaff(context);
    const s = await server();
    const service = context.getDb().asServiceRole;
    const settings = await s.getPlatformSettings(service);
    const automation = normalizeAutomation(settings?.automation ?? null);
    const [protections, bots, users] = await Promise.all([
      service.entities.Protection.list("-created_date", 200),
      service.entities.Bot.list("-created_date", 500),
      service.entities.User.list("-created_date", 1000),
    ]);
    const emails = new Map(asList(users).map((user) => [user.id, user.email]));
    return {
      automation,
      canEdit: context.user.staff_role === "super_admin",
      masters: automation.bots.masters.map((master) => ({ ...master, email: emails.get(master.user_id) ?? "—" })),
      protections: asList(protections).map((item) => ({ ...item, email: emails.get(item.created_by_id) ?? "—" })),
      bots: asList(bots).map((bot) => ({ ...botView(bot), email: emails.get(bot.created_by_id) ?? "—" })),
    };
  });

const TIER = z.object({ from: z.number().min(0).max(100_000_000), pct: z.number().min(0).max(100) });
const STRATEGY = z.object({
  id: z.string().regex(/^[a-z0-9_-]{2,30}$/),
  name: z.string().min(1).max(60),
  description: z.string().max(300),
  risk_level: z.string().max(20),
  type: z.enum(Object.keys(BOT_TYPES)),
  timeframe: z.enum(BOT_TIMEFRAMES),
  symbols: z.array(z.string().max(20)).min(1).max(10),
  risk_pct: z.number().min(0.1).max(10),
  sl_atr: z.number().min(0.3).max(10),
  tp_atr: z.number().min(0.3).max(20),
  fast: z.number().int().min(2).max(200),
  slow: z.number().int().min(3).max(400),
  enabled: z.boolean(),
});

export const adminSaveAutomation = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      protection: z.object({
        enabled: z.boolean(),
        min_deposit: z.number().min(0).max(10_000_000),
        max_protected: z.number().min(0).max(100_000_000),
        brackets: z.array(TIER).min(1).max(10),
        premium_pct: z.number().min(0).max(50),
        window_days: z.number().int().min(1).max(365),
        min_lots: z.number().min(0).max(10000),
        payout: z.enum(["cash", "bonus"]),
        review_required: z.boolean(),
      }),
      bots: z.object({
        enabled: z.boolean(),
        min_deposit: z.number().min(0).max(10_000_000),
        performance_fee_pct: z.number().min(0).max(50),
        max_risk_pct: z.number().min(0.1).max(10),
        max_positions: z.number().int().min(1).max(20),
        max_drawdown_pct: z.number().min(5).max(100),
        allowed_symbols: z.array(z.string().max(20)).min(1).max(40),
        strategies: z.array(STRATEGY).max(20),
        masters: z.array(z.object({ email: z.string().email(), name: z.string().min(1).max(60), description: z.string().max(300), enabled: z.boolean() })).max(20),
      }),
    })
  )
  .handler(async ({ data, context }) => {
    // Only a super administrator changes the rules.
    assertStaff(context, []);
    const s = await server();
    const service = context.getDb().asServiceRole;
    const masters = [];
    for (const master of data.bots.masters) {
      const users = await service.entities.User.filter({ email: master.email.toLowerCase() });
      const user = asList(users)[0];
      if (!user) throw fail(`Aucun compte pour ${master.email} : le trader copié doit avoir un compte Fintex.`);
      masters.push({ user_id: user.id, name: master.name, description: master.description, enabled: master.enabled });
    }
    const automation = normalizeAutomation({ protection: data.protection, bots: { ...data.bots, masters } });
    const existing = await s.getPlatformSettings(service);
    if (existing) await service.entities.PlatformSetting.update(existing.id, { automation });
    else await service.entities.PlatformSetting.create({ automation });
    await s.audit(context.user, "automation.update", existing?.id ?? null, {
      protection: automation.protection,
      bots: { ...automation.bots, strategies: automation.bots.strategies.map((item) => item.id), masters: masters.map((item) => item.user_id) },
    });
    return { automation };
  });

export const adminReviewProtection = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().min(1).max(64), approve: z.boolean(), note: z.string().max(300).optional() }))
  .handler(async ({ data, context }) => {
    assertStaff(context, ["admin", "finance"]);
    const s = await server();
    const service = context.getDb().asServiceRole;
    const protection = await service.entities.Protection.get(data.id);
    if (protection.status !== "awaiting_review") throw fail("Ce remboursement a déjà été traité.", 409);
    if (data.approve) {
      await service.entities.Protection.update(protection.id, { status: "approved", reviewed_by: context.user.email }, { where: { status: "awaiting_review" } });
      await s.creditProtectionRefund(service, { ...protection, status: "approved" }, protection.refund, context.user);
    } else {
      await service.entities.Protection.update(
        protection.id,
        { status: "rejected", reviewed_by: context.user.email, review_note: data.note ?? "" },
        { where: { status: "awaiting_review" } }
      );
      await s.audit(context.user, "protection.reject", protection.id, { note: data.note ?? "" });
      const { notifyUser } = await import("@/lib/notify.server");
      await notifyUser(service, protection.created_by_id, {
        title: "Remboursement de protection refusé",
        message: data.note ? `Motif : ${data.note}` : "Contactez le support pour plus d'informations.",
        category: "account",
        severity: "warning",
        link: "/bots",
      });
    }
    return { ok: true };
  });
