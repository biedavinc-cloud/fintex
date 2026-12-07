import { t } from "@/i18n/core";
import { useEffect, useMemo, useState } from "react";
import OrderProgress, { clientStatus } from "@/components/funds/OrderProgress";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { getFinancialHistory } from "@/lib/account-fns";
import { formatMoney } from "@/lib/instruments";
import { formatDateTime } from "@/lib/format";
import { providerLabel } from "@/lib/psp";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatCard from "@/components/app/StatCard";
import { Badge } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/historique-financier")({
  head: () => ({ meta: [{ title: t("Historique dépôts & retraits · Fintex Capital") }] }),
  component: FinancialHistoryPage,
});


function FinancialHistoryPage() {
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    getFinancialHistory()
      .then(setData)
      .catch(() => setData({ orders: [], transactions: [] }));
  }, []);

  const orders = data?.orders ?? [];

  const stats = useMemo(() => {
    const completedDeposits = orders.filter((order) => order.type === "deposit" && order.status === "completed");
    const completedWithdrawals = orders.filter((order) => order.type === "withdrawal" && order.status === "completed");
    return {
      deposits: completedDeposits.reduce((sum, order) => sum + Number(order.credited_amount ?? order.amount), 0),
      withdrawals: completedWithdrawals.reduce((sum, order) => sum + order.amount, 0),
      pending: orders.filter((order) => ["pending", "awaiting_review", "approved"].includes(order.status)).length,
    };
  }, [orders]);

  const rows = orders.filter((order) => (filter === "all" ? true : order.type === filter));

  return (
    <AppShell>
      <PageHeader
        eyebrow="Trésorerie"
        title="Historique dépôts & retraits"
        subtitle="Chaque mouvement, son moyen de paiement, sa référence et son statut de validation."
        actions={
          <Link to="/gestion-fonds" className="bg-[#10B981] px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#06241A]">
            Nouvelle opération
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Dépôts validés" value={`$${formatMoney(stats.deposits)}`} tone="up" />
        <StatCard label="Retraits validés" value={`$${formatMoney(stats.withdrawals)}`} tone="down" />
        <StatCard label="En cours" value={stats.pending} hint="En attente ou en validation" />
        <StatCard label="Opérations" value={orders.length} hint="Total historique" />
      </div>

      <div className="mt-3 flex flex-wrap gap-1">
        {[
          ["all", "Toutes"],
          ["deposit", "Dépôts"],
          ["withdrawal", "Retraits"],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] ${
              filter === key
                ? "border-[#10B981]/50 bg-[#10B981]/10 text-[#10B981]"
                : "border-[#1F2937] text-[#9CA3AF] hover:text-[#F9FAFB]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-3">
        <Panel title="Mouvements de fonds" subtitle={`${rows.length} opération(s)`} bodyClassName="">
          {!data ? (
            <div className="grid place-items-center py-12">
              <Loader2 className="h-4 w-4 animate-spin text-[#10B981]" />
            </div>
          ) : rows.length === 0 ? (
            <p className="px-4 py-10 text-center text-[11.5px] text-[#6B7280]">Aucune opération enregistrée.</p>
          ) : (
            rows.map((order) => {
              const status = clientStatus(order);
              return (
                <div key={order.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2937]/70 px-4 py-2.5 last:border-0">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-[11.5px] font-semibold text-[#F9FAFB]">
                      <span className={order.type === "deposit" ? "text-[#10B981]" : "text-[#EF4444]"}>
                        {order.type === "deposit" ? "Dépôt" : "Retrait"}
                      </span>
                      <span className="tnum">${formatMoney(order.credited_amount ?? order.amount)}</span>
                      <span className="font-normal text-[#6B7280]">{providerLabel(order.provider)}</span>
                    </p>
                    <p className="truncate text-[9.5px] text-[#6B7280]">
                      {order.reference} · {formatDateTime(order.created_date)}
                      {order.external_ref && ` · réf. ${order.external_ref}`}
                    </p>
                    {order.admin_note && <p className="text-[9.5px] text-[#F59E0B]">Motif : {order.admin_note}</p>}
                    {order.payout_ref && <p className="truncate text-[9.5px] text-[#6B7280]">Réf. d'envoi : {order.payout_ref}</p>}
                    <OrderProgress order={order} />
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={status.tone}>{status.label}</Badge>
                    {order.reviewed_at && (
                      <span className="text-[9px] text-[#4B5563]">{formatDateTime(order.reviewed_at)}</span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </Panel>
      </div>
    </AppShell>
  );
}