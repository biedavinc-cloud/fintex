import { t } from "@/i18n/core";
import { useCallback, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "@/lib/toast";
import { Loader2 } from "lucide-react";
import { useLivePrices } from "@/hooks/useLivePrices";
import { usePendingOrders, useTradingState } from "@/hooks/useTradingState";
import { closePosition } from "@/lib/server-fns";
import { cancelPendingOrder } from "@/lib/orders-fns";
import { formatMoney, formatPrice, getInstrument, positionPnl } from "@/lib/instruments";
import { formatDateTime } from "@/lib/format";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatCard from "@/components/app/StatCard";
import { Badge, GhostButton, TextField } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/historique-positions")({
  head: () => ({ meta: [{ title: t("Ordres & positions · Fintex Capital") }] }),
  component: OrdersPage,
});

const TABS = [
  { id: "open", label: "Ouvertes" },
  { id: "pending", label: "En attente" },
  { id: "closed", label: "Clôturées" },
];

const REASONS = { stop_loss: "Stop-loss", take_profit: "Take-profit", admin: "Desk", manual: "Manuel", demo_reset: "Fin du compte démo", stop_out: "Stop-out", bot: "Bot" };

function OrdersPage() {
  const { account, open, pending, closed, loading, reload } = useTradingState();
  const [tab, setTab] = useState("open");
  const [query, setQuery] = useState("");
  const [result, setResult] = useState("all");
  const [busyId, setBusyId] = useState(null);

  const symbols = useMemo(
    () => [...new Set([...open, ...pending, ...closed].map((row) => row.symbol))],
    [open, pending, closed]
  );
  const prices = useLivePrices(symbols);
  const openMarketPrices = useLivePrices(symbols, { liveOnly: true });

  const onTriggered = useCallback(() => {
    toast.success("Ordre en attente déclenché");
    reload().catch(() => {});
  }, [reload]);

  usePendingOrders(pending, openMarketPrices, onTriggered);

  const stats = useMemo(() => {
    const rows = closed ?? [];
    const wins = rows.filter((position) => (position.pnl ?? 0) > 0);
    const total = rows.reduce((sum, position) => sum + (position.pnl ?? 0), 0);
    const best = rows.reduce((max, position) => Math.max(max, position.pnl ?? 0), 0);
    const worst = rows.reduce((min, position) => Math.min(min, position.pnl ?? 0), 0);
    return {
      count: rows.length,
      winRate: rows.length ? Math.round((wins.length / rows.length) * 100) : 0,
      total,
      best,
      worst,
      wins: wins.length,
      losses: rows.length - wins.length,
    };
  }, [closed]);

  const filterRow = (row) => {
    const term = query.toLowerCase().trim();
    if (term && !`${row.symbol} ${row.name}`.toLowerCase().includes(term)) return false;
    if (tab !== "closed" || result === "all") return true;
    return result === "win" ? (row.pnl ?? 0) > 0 : (row.pnl ?? 0) <= 0;
  };

  const rows = { open: open ?? [], pending: pending ?? [], closed: closed ?? [] }[tab].filter(filterRow);

  const close = async (position) => {
    setBusyId(position.id);
    try {
      const current = prices[position.symbol] ?? position.entry_price;
      await closePosition({ data: { positionId: position.id, price: current, reason: "manual" } });
      await reload();
      toast.success("Position clôturée");
    } catch (error) {
      toast.error(error?.message || "Clôture impossible");
    } finally {
      setBusyId(null);
    }
  };

  const cancel = async (order) => {
    setBusyId(order.id);
    try {
      await cancelPendingOrder({ data: { orderId: order.id } });
      await reload();
      toast.success("Ordre annulé");
    } catch (error) {
      toast.error(error?.message || "Annulation impossible");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppShell tier={account?.tier}>
      <PageHeader
        eyebrow="Exécution"
        title="Ordres & positions"
        subtitle="Positions ouvertes, ordres en attente de déclenchement et historique complet des trades clôturés."
        actions={
          <Link
            to="/analyse-performance"
            className="border border-[#1F2937] px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#9CA3AF] hover:text-[#F9FAFB]"
          >
            Performance
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Trades clôturés" value={stats.count} hint={`${stats.wins} gagnants · ${stats.losses} perdants`} />
        <StatCard label="Taux de réussite" value={`${stats.winRate}%`} tone={stats.winRate >= 50 ? "up" : "down"} />
        <StatCard
          label="Résultat net"
          value={`${stats.total >= 0 ? "+" : "−"}$${formatMoney(Math.abs(stats.total))}`}
          tone={stats.total >= 0 ? "up" : "down"}
        />
        <StatCard
          label="Meilleur / pire"
          value={`$${formatMoney(stats.best)}`}
          hint={`Pire : −$${formatMoney(Math.abs(stats.worst))}`}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <div className="flex gap-1">
          {TABS.map((item) => {
            const count = { open: open?.length ?? 0, pending: pending?.length ?? 0, closed: closed?.length ?? 0 }[item.id];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`border px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] ${
                  tab === item.id
                    ? "border-[#10B981]/50 bg-[#10B981]/10 text-[#10B981]"
                    : "border-[#1F2937] text-[#9CA3AF] hover:text-[#F9FAFB]"
                }`}
              >
                {item.label} ({count})
              </button>
            );
          })}
        </div>
        <div className="w-full max-w-[240px]">
          <TextField value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filtrer par instrument" />
        </div>
        {tab === "closed" && (
          <div className="flex gap-1">
            {[
              ["all", "Toutes"],
              ["win", "Gagnantes"],
              ["loss", "Perdantes"],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setResult(key)}
                className={`border px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] ${
                  result === key
                    ? "border-[#10B981]/50 bg-[#10B981]/10 text-[#10B981]"
                    : "border-[#1F2937] text-[#9CA3AF] hover:text-[#F9FAFB]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mt-3">
        <Panel
          title={TABS.find((item) => item.id === tab)?.label}
          subtitle={`${rows.length} ligne(s)`}
          bodyClassName=""
        >
          {loading ? (
            <div className="grid place-items-center py-12">
              <Loader2 className="h-4 w-4 animate-spin text-[#10B981]" />
            </div>
          ) : rows.length === 0 ? (
            <p className="px-4 py-10 text-center text-[11.5px] text-[#6B7280]">Aucune ligne pour ce filtre.</p>
          ) : (
            <div className="overflow-x-auto">
              {tab === "pending" ? (
                <table className="w-full min-w-[780px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#1F2937] text-[9px] uppercase tracking-[0.14em] text-[#6B7280]">
                      <th className="px-4 py-2 font-semibold">Instrument</th>
                      <th className="px-4 py-2 font-semibold">Type</th>
                      <th className="px-4 py-2 font-semibold">Sens</th>
                      <th className="px-4 py-2 font-semibold">Lots</th>
                      <th className="px-4 py-2 font-semibold">Déclenchement</th>
                      <th className="px-4 py-2 font-semibold">Prix actuel</th>
                      <th className="px-4 py-2 font-semibold">Créé le</th>
                      <th className="px-4 py-2 text-right font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((order) => {
                      const digits = getInstrument(order.symbol)?.digits ?? 2;
                      const current = prices[order.symbol] ?? order.trigger_price;
                      return (
                        <tr key={order.id} className="border-b border-[#1F2937]/60 text-[11.5px] text-[#D1D5DB] last:border-0">
                          <td className="px-4 py-2.5">
                            <span className="font-semibold text-[#F9FAFB]">{order.symbol}</span>
                            <span className="ml-2 text-[10px] text-[#6B7280]">{order.name}</span>
                          </td>
                          <td className="px-4 py-2.5">
                            <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#60A5FA]">
                              {order.order_type === "limit" ? "Limite" : "Stop"}
                            </span>
                          </td>
                          <td className="px-4 py-2.5">
                            <Badge tone={order.side === "buy" ? "up" : "down"}>
                              {order.side === "buy" ? "Achat" : "Vente"}
                            </Badge>
                          </td>
                          <td className="tnum px-4 py-2.5">{order.lots}</td>
                          <td className="tnum px-4 py-2.5">{formatPrice(order.trigger_price, digits)}</td>
                          <td className="tnum px-4 py-2.5 text-[#9CA3AF]">{formatPrice(current, digits)}</td>
                          <td className="px-4 py-2.5 text-[10.5px] text-[#9CA3AF]">{formatDateTime(order.created_date)}</td>
                          <td className="px-4 py-2.5 text-right">
                            <GhostButton className="px-2 py-1 text-[9px]" disabled={busyId === order.id} onClick={() => cancel(order)}>
                              Annuler
                            </GhostButton>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <table className="w-full min-w-[820px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#1F2937] text-[9px] uppercase tracking-[0.14em] text-[#6B7280]">
                      <th className="px-4 py-2 font-semibold">Instrument</th>
                      <th className="px-4 py-2 font-semibold">Sens</th>
                      <th className="px-4 py-2 font-semibold">Lots</th>
                      <th className="px-4 py-2 font-semibold">Entrée</th>
                      <th className="px-4 py-2 font-semibold">{tab === "closed" ? "Sortie" : "Actuel"}</th>
                      <th className="px-4 py-2 font-semibold">SL / TP</th>
                      <th className="px-4 py-2 font-semibold">{tab === "closed" ? "Motif" : "Ouverte le"}</th>
                      <th className="px-4 py-2 text-right font-semibold">P&amp;L</th>
                      {tab === "open" && <th className="px-4 py-2 text-right font-semibold">Action</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((position) => {
                      const digits = getInstrument(position.symbol)?.digits ?? 2;
                      const current = prices[position.symbol] ?? position.entry_price;
                      const pnl = tab === "closed" ? position.pnl ?? 0 : positionPnl(position, current);
                      const positive = pnl >= 0;
                      return (
                        <tr key={position.id} className="border-b border-[#1F2937]/60 text-[11.5px] text-[#D1D5DB] last:border-0">
                          <td className="px-4 py-2.5">
                            <span className="font-semibold text-[#F9FAFB]">{position.symbol}</span>
                            <span className="ml-2 text-[10px] text-[#6B7280]">{position.name}</span>
                          </td>
                          <td className="px-4 py-2.5">
                            <Badge tone={position.side === "buy" ? "up" : "down"}>
                              {position.side === "buy" ? "Achat" : "Vente"}
                            </Badge>
                          </td>
                          <td className="tnum px-4 py-2.5">{position.lots}</td>
                          <td className="tnum px-4 py-2.5">{formatPrice(position.entry_price, digits)}</td>
                          <td className="tnum px-4 py-2.5">
                            {formatPrice(tab === "closed" ? position.close_price ?? 0 : current, digits)}
                          </td>
                          <td className="tnum px-4 py-2.5 text-[10.5px] text-[#9CA3AF]">
                            {position.stop_loss ? formatPrice(position.stop_loss, digits) : "—"} /{" "}
                            {position.take_profit ? formatPrice(position.take_profit, digits) : "—"}
                          </td>
                          <td className="px-4 py-2.5 text-[10.5px] text-[#9CA3AF]">
                            {tab === "closed"
                              ? REASONS[position.close_reason] ?? "Manuel"
                              : formatDateTime(position.opened_at ?? position.created_date)}
                          </td>
                          <td className={`tnum px-4 py-2.5 text-right font-semibold ${positive ? "text-[#10B981]" : "text-[#EF4444]"}`}>
                            {positive ? "+" : "−"}${formatMoney(Math.abs(pnl))}
                          </td>
                          {tab === "open" && (
                            <td className="px-4 py-2.5 text-right">
                              <GhostButton className="px-2 py-1 text-[9px]" disabled={busyId === position.id} onClick={() => close(position)}>
                                Clôturer
                              </GhostButton>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </Panel>
      </div>
    </AppShell>
  );
}