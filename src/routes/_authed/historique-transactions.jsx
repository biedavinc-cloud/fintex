import { t } from "@/i18n/core";
import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTradingState } from "@/hooks/useTradingState";
import { formatMoney } from "@/lib/instruments";
import { formatDateTime } from "@/lib/format";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatCard from "@/components/app/StatCard";
import { Badge } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/historique-transactions")({
  head: () => ({ meta: [{ title: t("Historique des transactions · Fintex Capital") }] }),
  component: HistoryPage,
});

const FILTERS = [
  { key: "all", label: "Tout" },
  { key: "deposit", label: "Dépôts" },
  { key: "bonus", label: "Bonus" },
  { key: "withdrawal", label: "Retraits" },
  { key: "trade", label: "Trades" },
  { key: "adjustment", label: "Ajustements" },
];

const LABELS = {
  deposit: "Dépôt",
  withdrawal: "Retrait",
  trade: "Trade",
  fee: "Frais",
  bonus: "Bonus",
  adjustment: "Ajustement",
};

function HistoryPage() {
  const { account, transactions, closed, loading } = useTradingState();
  const [filter, setFilter] = useState("all");

  const rows = filter === "all" ? transactions : transactions.filter((tx) => tx.type === filter);
  const deposits = transactions
    .filter((tx) => tx.type === "deposit" && tx.status === "completed")
    .reduce((sum, tx) => sum + tx.amount, 0);
  const withdrawals = transactions
    .filter((tx) => tx.type === "withdrawal" && tx.status === "completed")
    .reduce((sum, tx) => sum + tx.amount, 0);
  const tradeResults = transactions.filter((tx) => tx.type === "trade").reduce((sum, tx) => sum + tx.amount, 0);

  return (
    <AppShell tier={account?.tier}>
      <PageHeader
        eyebrow="Compte"
        title="Historique des transactions"
        subtitle="Suivi financier complet : dépôts, retraits et résultats de trades, avec référence et statut."
        actions={
          <Link
            to="/gestion-fonds"
            className="bg-[#10B981] px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#06241A]"
          >
            Déposer / Retirer
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Solde actuel" value={`$${formatMoney(account?.balance ?? 0)}`} />
        <StatCard label="Dépôts" value={`$${formatMoney(deposits)}`} tone="up" />
        <StatCard label="Retraits" value={`$${formatMoney(withdrawals)}`} tone="down" />
        <StatCard
          label="Résultats de trades"
          value={`${tradeResults >= 0 ? "+" : "−"}$${formatMoney(Math.abs(tradeResults))}`}
          tone={tradeResults >= 0 ? "up" : "down"}
        />
      </div>

      <div className="mt-3">
        <Panel
          title="Toutes les transactions"
          subtitle={`${rows.length} opération(s)`}
          bodyClassName=""
          actions={
            <div className="flex flex-wrap gap-1">
              {FILTERS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setFilter(item.key)}
                  className={`border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] ${
                    filter === item.key
                      ? "border-[#10B981]/50 bg-[#10B981]/10 text-[#10B981]"
                      : "border-[#1F2937] text-[#9CA3AF] hover:text-[#F9FAFB]"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          }
        >
          <div className="hidden grid-cols-[1fr_0.8fr_1fr_0.9fr_0.8fr] gap-3 border-b border-[#1F2937] px-4 py-1.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-[#6B7280] md:grid">
            <span>Date</span>
            <span>Type</span>
            <span>Méthode / Référence</span>
            <span className="text-right">Montant</span>
            <span className="text-right">Statut</span>
          </div>

          {loading ? (
            <p className="px-4 py-8 text-center text-[11px] text-[#6B7280]">Chargement…</p>
          ) : rows.length === 0 ? (
            <p className="px-4 py-8 text-center text-[11.5px] text-[#6B7280]">Aucune transaction pour ce filtre.</p>
          ) : (
            rows.map((tx) => {
              const positive =
                tx.type === "deposit" ||
                tx.type === "bonus" ||
                ((tx.type === "trade" || tx.type === "adjustment") && tx.amount >= 0);
              return (
                <div
                  key={tx.id}
                  className="grid grid-cols-2 gap-2 border-b border-[#1F2937]/70 px-4 py-2.5 last:border-0 md:grid-cols-[1fr_0.8fr_1fr_0.9fr_0.8fr] md:gap-3"
                >
                  <p className="tnum text-[10.5px] text-[#9CA3AF]">{formatDateTime(tx.created_date)}</p>
                  <div>
                    <Badge
                      tone={
                        tx.type === "deposit" || tx.type === "bonus"
                          ? "up"
                          : tx.type === "withdrawal"
                            ? "down"
                            : "info"
                      }
                    >
                      {LABELS[tx.type] ?? tx.type}
                    </Badge>
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[11px] text-[#D1D5DB]">{tx.method}</p>
                    <p className="truncate text-[9.5px] text-[#6B7280]">{tx.reference}</p>
                  </div>
                  <p
                    className={`tnum text-right text-[11.5px] font-semibold ${
                      positive ? "text-[#10B981]" : "text-[#EF4444]"
                    }`}
                  >
                    {positive ? "+" : "−"}${formatMoney(Math.abs(tx.amount))}
                  </p>
                  <div className="text-right">
                    <Badge tone={tx.status === "completed" ? "neutral" : tx.status === "pending" ? "warn" : "down"}>
                      {tx.status === "completed" ? "Terminé" : tx.status === "pending" ? "En attente" : "Échoué"}
                    </Badge>
                  </div>
                </div>
              );
            })
          )}
        </Panel>
      </div>

      <div className="mt-3">
        <Panel title="Trades clôturés" subtitle={`${closed.length} trade(s) · résultats réalisés`} bodyClassName="">
          {closed.length === 0 ? (
            <p className="px-4 py-8 text-center text-[11.5px] text-[#6B7280]">Aucun trade clôturé.</p>
          ) : (
            closed.slice(0, 12).map((position) => (
              <div key={position.id} className="flex items-center justify-between gap-3 border-b border-[#1F2937]/70 px-4 py-2.5 last:border-0">
                <div>
                  <p className="text-[11.5px] font-semibold text-[#F9FAFB]">{position.symbol}</p>
                  <p className="text-[9.5px] text-[#6B7280]">
                    {position.side === "buy" ? "Achat" : "Vente"} · {position.lots} lot(s) ·{" "}
                    {formatDateTime(position.closed_at ?? position.updated_date)}
                  </p>
                </div>
                <p
                  className={`tnum text-[11.5px] font-semibold ${
                    (position.pnl ?? 0) >= 0 ? "text-[#10B981]" : "text-[#EF4444]"
                  }`}
                >
                  {(position.pnl ?? 0) >= 0 ? "+" : "−"}${formatMoney(Math.abs(position.pnl ?? 0))}
                </p>
              </div>
            ))
          )}
        </Panel>
      </div>
    </AppShell>
  );
}