import { t } from "@/i18n/core";
import { uiLocale } from "@/i18n/core";
import { useUiColors } from "@/lib/ui-colors";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { INSTRUMENTS, formatMoney, positionPnl, requiredMargin } from "@/lib/instruments";
import { useLivePrices } from "@/hooks/useLivePrices";
import { useTradingState } from "@/hooks/useTradingState";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatCard from "@/components/app/StatCard";

export const Route = createFileRoute("/_authed/analyse-performance")({
  head: () => ({ meta: [{ title: t("Analyse de performance · Fintex Capital") }] }),
  component: PerformancePage,
});

const ALL = INSTRUMENTS.map((inst) => inst.symbol);
const tooltipStyle = (ui) => ({
  background: ui.inset,
  border: `1px solid ${ui.line}`,
  borderRadius: 0,
  fontSize: 11,
  color: ui.strong,
});

function PerformancePage() {
  const ui = useUiColors();
  const TOOLTIP_STYLE = tooltipStyle(ui);
  const { account, open, closed, loading } = useTradingState();
  const prices = useLivePrices(ALL);

  const starting = account?.starting_balance ?? 25000;
  const balance = account?.balance ?? starting;
  const floating = open.reduce(
    (sum, position) => sum + positionPnl(position, prices[position.symbol] ?? position.entry_price),
    0
  );
  const usedMargin = open.reduce(
    (sum, position) => sum + requiredMargin(position.symbol, position.lots, prices[position.symbol] ?? position.entry_price),
    0
  );

  const ordered = [...closed].sort(
    (a, b) => new Date(a.closed_at ?? a.updated_date) - new Date(b.closed_at ?? b.updated_date)
  );

  let running = starting;
  const equityCurve = [{ label: "Départ", equity: starting }];
  ordered.forEach((position, index) => {
    running += position.pnl ?? 0;
    equityCurve.push({ label: `#${index + 1}`, equity: Number(running.toFixed(2)) });
  });

  const monthly = ordered.reduce((acc, position) => {
    const key = new Date(position.closed_at ?? position.updated_date).toLocaleDateString(uiLocale(), {
      timeZone: "Asia/Dubai",
      month: "short",
      year: "2-digit",
    });
    const existing = acc.find((row) => row.month === key);
    if (existing) existing.pnl += position.pnl ?? 0;
    else acc.push({ month: key, pnl: Number((position.pnl ?? 0).toFixed(2)) });
    return acc;
  }, []);

  const wins = ordered.filter((position) => (position.pnl ?? 0) > 0);
  const losses = ordered.filter((position) => (position.pnl ?? 0) < 0);
  const grossWin = wins.reduce((sum, position) => sum + position.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((sum, position) => sum + position.pnl, 0));
  const netPnl = ordered.reduce((sum, position) => sum + (position.pnl ?? 0), 0);
  const winRate = ordered.length ? Math.round((wins.length / ordered.length) * 100) : 0;
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0;
  const best = ordered.length ? Math.max(...ordered.map((position) => position.pnl ?? 0)) : 0;
  const worst = ordered.length ? Math.min(...ordered.map((position) => position.pnl ?? 0)) : 0;
  const pieData = [
    { name: "Gagnants", value: wins.length, color: "#10B981" },
    { name: "Perdants", value: losses.length, color: "#EF4444" },
  ].filter((slice) => slice.value > 0);

  return (
    <AppShell tier={account?.tier}>
      <PageHeader
        eyebrow="Analyse"
        title="Analyse de performance"
        subtitle="Évolution du capital, taux de réussite et profits accumulés, calculés sur vos trades clôturés."
        actions={
          <Link
            to="/historique-transactions"
            className="border border-ui-line px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ui-muted transition-colors hover:text-ui-strong"
          >
            Historique
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Capital actuel" value={`$${formatMoney(balance + floating)}`} hint={`Flottant ${floating >= 0 ? "+" : "−"}$${formatMoney(Math.abs(floating))}`} />
        <StatCard
          label="P&L net réalisé"
          value={`${netPnl >= 0 ? "+" : "−"}$${formatMoney(Math.abs(netPnl))}`}
          tone={netPnl >= 0 ? "up" : "down"}
          hint={`${ordered.length} trades clôturés`}
        />
        <StatCard label="Taux de réussite" value={`${winRate}%`} hint={`${wins.length} gagnants / ${losses.length} perdants`} />
        <StatCard
          label="Profit factor"
          value={Number.isFinite(profitFactor) ? profitFactor.toFixed(2) : "∞"}
          hint="Gains bruts / pertes brutes"
        />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1.5fr_1fr]">
        <Panel title="Évolution du portefeuille" subtitle="Capital cumulé après chaque trade clôturé">
          {equityCurve.length < 2 ? (
            <div className="flex h-[260px] flex-col items-center justify-center text-center">
              <p className="text-[11.5px] text-ui-muted">Aucun trade clôturé pour tracer la courbe.</p>
              <Link to="/terminal" className="mt-2 text-[11px] font-semibold text-[#10B981] underline">
                Passer un premier ordre
              </Link>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={equityCurve} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="equityFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10B981" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#10B981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={ui.line} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: ui.subtle, fontSize: 10 }} axisLine={{ stroke: ui.line }} tickLine={false} />
                <YAxis
                  tick={{ fill: ui.subtle, fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  domain={["dataMin - 200", "dataMax + 200"]}
                  tickFormatter={(value) => `$${Math.round(value / 1000)}k`}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(value) => [`$${formatMoney(value)}`, "Capital"]}
                  labelStyle={{ color: ui.muted }}
                />
                <Area type="monotone" dataKey="equity" stroke="#10B981" strokeWidth={2} fill="url(#equityFill)" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </Panel>

        <Panel title="Répartition des résultats" subtitle="Trades gagnants vs perdants">
          {pieData.length === 0 ? (
            <div className="flex h-[260px] items-center justify-center text-[11.5px] text-ui-subtle">
              Pas encore de données
            </div>
          ) : (
            <div className="relative">
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={60} outerRadius={88} paddingAngle={2} stroke="none">
                    {pieData.map((slice) => (
                      <Cell key={slice.name} fill={slice.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="tnum text-[20px] font-semibold text-ui-strong">{winRate}%</span>
                <span className="text-[9px] uppercase tracking-[0.16em] text-ui-subtle">réussite</span>
              </div>
            </div>
          )}
          <div className="mt-1 flex justify-center gap-4">
            {pieData.map((slice) => (
              <span key={slice.name} className="flex items-center gap-1.5 text-[10px] text-ui-muted">
                <span className="h-2 w-2" style={{ background: slice.color }} />
                {slice.name} · {slice.value}
              </span>
            ))}
          </div>
        </Panel>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1.5fr_1fr]">
        <Panel title="P&L par mois" subtitle="Résultat réalisé, regroupé par mois">
          {monthly.length === 0 ? (
            <div className="flex h-[200px] items-center justify-center text-[11.5px] text-ui-subtle">
              Pas encore de données
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={monthly} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid stroke={ui.line} vertical={false} />
                <XAxis dataKey="month" tick={{ fill: ui.subtle, fontSize: 10 }} axisLine={{ stroke: ui.line }} tickLine={false} />
                <YAxis tick={{ fill: ui.subtle, fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(value) => [`$${formatMoney(Math.abs(value))}`, value >= 0 ? "Gain" : "Perte"]}
                />
                <Bar dataKey="pnl" radius={[2, 2, 0, 0]}>
                  {monthly.map((row) => (
                    <Cell key={row.month} fill={row.pnl >= 0 ? "#10B981" : "#EF4444"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </Panel>

        <Panel title="Détail des performances">
          <div className="space-y-2">
            {[
              { label: "Gains bruts", value: `+$${formatMoney(grossWin)}`, tone: "text-[#10B981]" },
              { label: "Pertes brutes", value: `−$${formatMoney(grossLoss)}`, tone: "text-[#EF4444]" },
              { label: "Meilleur trade", value: `+$${formatMoney(best)}`, tone: "text-[#10B981]" },
              { label: "Pire trade", value: `−$${formatMoney(Math.abs(worst))}`, tone: "text-[#EF4444]" },
              { label: "Gain moyen", value: `$${formatMoney(wins.length ? grossWin / wins.length : 0)}`, tone: "text-ui-body" },
              { label: "Perte moyenne", value: `$${formatMoney(losses.length ? grossLoss / losses.length : 0)}`, tone: "text-ui-body" },
              { label: "Marge utilisée", value: `$${formatMoney(usedMargin)}`, tone: "text-ui-body" },
              { label: "Retour sur capital", value: `${(((balance - starting) / starting) * 100 || 0).toFixed(2)}%`, tone: balance >= starting ? "text-[#10B981]" : "text-[#EF4444]" },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between border-b border-ui-line/60 pb-1.5">
                <span className="text-[10.5px] text-ui-subtle">{row.label}</span>
                <span className={`tnum text-[11px] font-semibold ${row.tone}`}>{row.value}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {loading && <p className="mt-3 text-center text-[10.5px] text-ui-subtle">Chargement des données…</p>}
    </AppShell>
  );
}