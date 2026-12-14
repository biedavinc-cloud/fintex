// Back-office: health of the price feeds, per asset class (which instruments are tradable right now, which are
// only delayed, closed or stale, and from which source).
import { createServerFn } from "@tanstack/react-start";
import { requireUser } from "@/lib/auth-middleware";
import { INSTRUMENTS } from "@/lib/instruments";

export const adminFeedHealth = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    if (context.user?.role !== "admin") throw Object.assign(new Error("Accès réservé aux administrateurs"), { status: 403 });
    const { getMarketSnapshot } = await import("@/lib/market-data.server");
    const { quotes } = await getMarketSnapshot({ refresh: true });
    const classes = {};
    for (const inst of INSTRUMENTS) {
      const q = quotes[inst.symbol];
      const row = (classes[inst.assetClass] ??= { assetClass: inst.assetClass, total: 0, tradable: 0, delayed: 0, closed: 0, missing: 0, sources: {}, symbols: [] });
      row.total += 1;
      const state = !q ? "missing" : q.delayed ? "delayed" : q.tradable ? "tradable" : !q.market_open ? "closed" : "stale";
      if (state === "tradable") row.tradable += 1;
      else if (state === "delayed") row.delayed += 1;
      else if (state === "closed") row.closed += 1;
      else row.missing += 1;
      if (q) row.sources[q.source] = (row.sources[q.source] ?? 0) + 1;
      row.symbols.push({ symbol: inst.symbol, state, source: q?.source ?? null, age: q?.age ?? null });
    }
    return { at: new Date().toISOString(), classes: Object.values(classes) };
  });
