import { t } from "@/i18n/core";
import { createFileRoute, Link } from "@tanstack/react-router";
import { INSTRUMENTS, formatMoney, formatPrice, getInstrument, positionPnl, requiredMargin } from "@/lib/instruments";
import { useLivePrices } from "@/hooks/useLivePrices";
import { useTradingState } from "@/hooks/useTradingState";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatCard from "@/components/app/StatCard";
import AccountBar from "@/components/terminal/AccountBar";

export const Route = createFileRoute("/_authed/portfolio")({
  head: () => ({ meta: [{ title: t("Portefeuille · Fintex Capital") }] }),
  component: PortfolioPage,
});

const ALL = INSTRUMENTS.map((inst) => inst.symbol);

function PortfolioPage() {
  const { account, open, closed, loading } = useTradingState();
  const prices = useLivePrices(ALL);

  const floating = open.reduce(
    (sum, position) => sum + positionPnl(position, prices[position.symbol] ?? position.entry_price),
    0
  );
  const usedMargin = open.reduce(
    (sum, position) => sum + requiredMargin(position.symbol, position.lots, prices[position.symbol] ?? position.entry_price),
    0
  );
  const balance = account?.balance ?? 0;
  const equity = balance + floating;
  const starting = account?.starting_balance ?? balance;
  const realized = closed.reduce((sum, position) => sum + (position.pnl ?? 0), 0);
  const wins = closed.filter((position) => (position.pnl ?? 0) > 0).length;
  const winRate = closed.length ? Math.round((wins / closed.length) * 100) : 0;

  return (
    <AppShell tier={account?.tier}>
      <PageHeader
        eyebrow="Compte"
        title="Portefeuille"
        subtitle="Vue consolidée de votre capital, de vos positions ouvertes et de vos trades clôturés."
        actions={
          <Link
            to="/terminal"
            className="bg-[#10B981] px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#06241A]"
          >
            Ouvrir le terminal
          </Link>
        }
      />

      <AccountBar
        equity={equity}
        balance={balance}
        freeMargin={equity - usedMargin}
        marginLevel={usedMargin > 0 ? (equity / usedMargin) * 100 : 0}
        floating={floating}
        loading={loading}
      />

      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Trades clôturés" value={closed.length} hint="Historique complet" />
        <StatCard
          label="P&L réalisé"
          value={`${realized >= 0 ? "+" : "−"}$${formatMoney(Math.abs(realized))}`}
          tone={realized >= 0 ? "up" : "down"}
          hint="Depuis l'ouverture du compte"
        />
        <StatCard label="Taux de réussite" value={`${winRate}%`} hint={`${wins} trades gagnants`} />
        <StatCard
          label="Performance"
          value={`${(((balance - starting) / starting) * 100 || 0).toFixed(2)}%`}
          tone={balance >= starting ? "up" : "down"}
          hint={`Capital initial $${formatMoney(starting)}`}
        />
      </div>

      <div className="mt-3">
        <Panel title="Positions ouvertes" subtitle={`${open.length} position(s) en cours`} bodyClassName="">
          {open.length === 0 ? (
            <p className="px-4 py-8 text-center text-[11.5px] text-[#6B7280]">Aucune position ouverte.</p>
          ) : (
            open.map((position) => {
              const inst = getInstrument(position.symbol);
              const current = prices[position.symbol] ?? position.entry_price;
              const pnl = positionPnl(position, current);
              return (
                <Link
                  key={position.id}
                  to="/details-position"
                  search={{ id: position.id }}
                  className="flex items-center justify-between gap-3 border-b border-[#1F2937]/70 px-4 py-2.5 transition-colors last:border-0 hover:bg-[#151E2D]"
                >
                  <div className="min-w-0">
                    <p className="text-[11.5px] font-semibold text-[#F9FAFB]">{position.symbol}</p>
                    <p className="truncate text-[9.5px] text-[#6B7280]">
                      {position.side === "buy" ? "Achat" : "Vente"} · {position.lots} lot(s)
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="tnum text-[11px] text-[#D1D5DB]">{formatPrice(current, inst?.digits ?? 2)}</p>
                    <p className={`tnum text-[11px] font-semibold ${pnl >= 0 ? "text-[#10B981]" : "text-[#EF4444]"}`}>
                      {pnl >= 0 ? "+" : "−"}${formatMoney(Math.abs(pnl))}
                    </p>
                  </div>
                </Link>
              );
            })
          )}
        </Panel>
      </div>

      <div className="mt-3">
        <Panel title="Historique des trades" subtitle="50 derniers trades clôturés" bodyClassName="">
          {loading ? (
            <p className="px-4 py-8 text-center text-[11px] text-[#6B7280]">Chargement…</p>
          ) : closed.length === 0 ? (
            <p className="px-4 py-8 text-center text-[11.5px] text-[#6B7280]">
              Aucun trade clôturé pour l'instant.
            </p>
          ) : (
            closed.map((position) => {
              const inst = getInstrument(position.symbol);
              const positive = (position.pnl ?? 0) >= 0;
              return (
                <div
                  key={position.id}
                  className="grid grid-cols-2 gap-2 border-b border-[#1F2937]/70 px-4 py-2.5 last:border-0 md:grid-cols-[1.2fr_0.6fr_0.6fr_0.9fr_0.9fr_0.9fr]"
                >
                  <div>
                    <p className="text-[11.5px] font-semibold text-[#F9FAFB]">{position.symbol}</p>
                    <p className="text-[9.5px] text-[#6B7280]">{inst?.name}</p>
                  </div>
                  <span
                    className={`w-fit px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
                      position.side === "buy" ? "bg-[#10B981]/15 text-[#10B981]" : "bg-[#EF4444]/15 text-[#EF4444]"
                    }`}
                  >
                    {position.side === "buy" ? "Achat" : "Vente"}
                  </span>
                  <p className="tnum text-right text-[11px] text-[#D1D5DB] md:text-left">{position.lots.toFixed(2)}</p>
                  <p className="tnum hidden text-right text-[11px] text-[#D1D5DB] md:block">
                    {formatPrice(position.entry_price, inst?.digits ?? 2)}
                  </p>
                  <p className="tnum hidden text-right text-[11px] text-[#D1D5DB] md:block">
                    {position.close_price ? formatPrice(position.close_price, inst?.digits ?? 2) : "—"}
                  </p>
                  <p className={`tnum text-right text-[11.5px] font-semibold ${positive ? "text-[#10B981]" : "text-[#EF4444]"}`}>
                    {positive ? "+" : "−"}${formatMoney(Math.abs(position.pnl ?? 0))}
                  </p>
                </div>
              );
            })
          )}
        </Panel>
      </div>
    </AppShell>
  );
}