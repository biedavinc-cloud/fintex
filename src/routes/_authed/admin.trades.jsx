import { t } from "@/i18n/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { downloadCsv } from "@/lib/csv";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "@/lib/toast";
import { Loader2, Search, Download } from "lucide-react";
import { adminCancelPendingOrder, adminListPositions } from "@/lib/admin-fns";
import { useLivePrices } from "@/hooks/useLivePrices";
import { formatMoney, formatPrice, getInstrument, positionPnl, requiredMargin } from "@/lib/instruments";
import { formatDateTime } from "@/lib/format";
import { Badge, GhostButton, TextField } from "@/components/app/ui";
import TradeRow from "@/components/admin/TradeRow";

export const Route = createFileRoute("/_authed/admin/trades")({
  head: () => ({ meta: [{ title: t("Contrôle des trades · Back-office Fintex") }] }),
  component: TradesControlPage,
});

const TABS = [
  { id: "open", label: "Ouvertes" },
  { id: "pending", label: "En attente" },
  { id: "closed", label: "Clôturées" },
];

const REASONS = { stop_loss: "Stop-loss", take_profit: "Take-profit", admin: "Desk", manual: "Manuel", demo_reset: "Fin du compte démo", stop_out: "Stop-out", bot: "Bot" };
const signed = (value) => `${value >= 0 ? "+" : "−"}$${formatMoney(Math.abs(value))}`;

function TradesControlPage() {
  const [scope, setScope] = useState("open");
  const [rows, setRows] = useState(null);
  const [search, setSearch] = useState("");
  const [side, setSide] = useState("all");
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setRows(await adminListPositions({ data: { scope } }));
  }, [scope]);

  useEffect(() => {
    setRows(null);
    load().catch(() => setRows([]));
  }, [load]);

  const symbols = useMemo(() => [...new Set((rows ?? []).map((row) => row.symbol))], [rows]);
  const prices = useLivePrices(symbols);

  const filtered = (rows ?? []).filter((row) => {
    const matchSide = side === "all" || row.side === side;
    const term = search.toLowerCase().trim();
    const matchSearch = !term
      ? true
      : `${row.client_name} ${row.client_email} ${row.symbol}`.toLowerCase().includes(term);
    return matchSide && matchSearch;
  });

  const totals = filtered.reduce(
    (acc, row) => {
      const price = prices[row.symbol] ?? row.entry_price ?? row.trigger_price;
      acc.clients.add(row.created_by_id);
      acc.lots += row.lots ?? 0;
      if (scope === "closed") {
        acc.pnl += row.pnl ?? 0;
        if ((row.pnl ?? 0) > 0) acc.wins += 1;
      } else if (scope === "open") {
        acc.pnl += positionPnl(row, price);
        acc.notional += row.lots * (getInstrument(row.symbol)?.contractSize ?? 1) * price;
        acc.margin += requiredMargin(row.symbol, row.lots, price);
      } else {
        acc.notional += row.lots * (getInstrument(row.symbol)?.contractSize ?? 1) * (row.trigger_price ?? price);
      }
      return acc;
    },
    { pnl: 0, notional: 0, margin: 0, lots: 0, wins: 0, clients: new Set() }
  );

  const cards =
    scope === "closed"
      ? [
          ["Trades clôturés", filtered.length, "text-ui-strong"],
          ["Clients", totals.clients.size, "text-ui-strong"],
          ["Résultat réalisé", signed(totals.pnl), totals.pnl >= 0 ? "text-[#10B981]" : "text-[#EF4444]"],
          ["Taux de réussite", `${filtered.length ? Math.round((totals.wins / filtered.length) * 100) : 0}%`, "text-ui-strong"],
        ]
      : scope === "pending"
        ? [
            ["Ordres en attente", filtered.length, "text-ui-strong"],
            ["Clients", totals.clients.size, "text-ui-strong"],
            ["Lots cumulés", totals.lots.toFixed(2), "text-ui-strong"],
            ["Valeur au déclenchement", `$${formatMoney(totals.notional, 0)}`, "text-ui-strong"],
          ]
        : [
            ["Positions ouvertes", filtered.length, "text-ui-strong"],
            ["Clients exposés", totals.clients.size, "text-ui-strong"],
            ["Exposition notionnelle", `$${formatMoney(totals.notional, 0)}`, "text-ui-strong"],
            ["P&L flottant", signed(totals.pnl), totals.pnl >= 0 ? "text-[#10B981]" : "text-[#EF4444]"],
          ];

  const cancelPending = async (row) => {
    setBusyId(row.id);
    try {
      await adminCancelPendingOrder({ data: { orderId: row.id } });
      toast.success("Ordre annulé");
      await load();
    } catch (error) {
      toast.error(error?.message || "Annulation impossible");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#C8A96A]">Salle des marchés</p>
          <h1 className="mt-1 font-display text-[22px] font-bold text-ui-strong">Contrôle des trades</h1>
          <p className="mt-1 max-w-[680px] text-[11px] leading-relaxed text-ui-muted">
            Supervision en temps réel : positions ouvertes, ordres en attente et historique clôturé. Ajustez une
            position (prix d'entrée, volume, protections, solde) ou clôturez-la au prix du marché.
          </p>
        </div>
        <button
            type="button"
            disabled={!rows?.length}
            onClick={() => downloadCsv(`trades-${new Date().toISOString().slice(0, 10)}.csv`, rows, [
              { label: "Client", value: (row) => row.client_email ?? row.email ?? "" },
              { label: "Instrument", value: "symbol" },
              { label: "Sens", value: "side" },
              { label: "Lots", value: "lots" },
              { label: "Entrée", value: "entry_price" },
              { label: "Prix demandé", value: (row) => row.requested_price ?? "" },
              { label: "Slippage (pips)", value: (row) => row.slippage_pips ?? "" },
              { label: "Clôture", value: "close_price" },
              { label: "P&L", value: "pnl" },
              { label: "Statut", value: "status" },
              { label: "Ouverture", value: (row) => row.opened_at ?? row.created_date },
              { label: "Fermeture", value: "closed_at" },
            ])}
            className="inline-flex items-center gap-1.5 border border-ui-line px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ui-muted hover:text-ui-strong disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
        <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#10B981]">
          <span className="h-1.5 w-1.5 animate-pulse bg-[#10B981]" /> Flux live
        </span>
      </div>

      <div className="mt-4 flex flex-wrap gap-1">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setScope(tab.id)}
            className={`border px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] ${
              scope === tab.id
                ? "border-[#C8A96A]/50 bg-[#C8A96A]/10 text-[#C8A96A]"
                : "border-ui-line text-ui-muted hover:text-ui-strong"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
        {cards.map(([label, value, tone]) => (
          <div key={label} className="border border-ui-line bg-ui-panel px-3.5 py-3">
            <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">{label}</p>
            <p className={`tnum mt-1 text-[18px] font-semibold ${tone}`}>{value}</p>
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-[280px]">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ui-subtle" />
          <TextField
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Client, e-mail ou symbole"
            className="pl-8"
          />
        </div>
        <div className="flex gap-1">
          {[
            ["all", "Toutes"],
            ["buy", "Achats"],
            ["sell", "Ventes"],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSide(key)}
              className={`border px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] ${
                side === key
                  ? "border-[#C8A96A]/50 bg-[#C8A96A]/10 text-[#C8A96A]"
                  : "border-ui-line text-ui-muted hover:text-ui-strong"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="ml-auto text-[10px] text-ui-subtle">
          Marge mobilisée : <span className="tnum text-ui-body">${formatMoney(totals.margin, 0)}</span>
        </p>
      </div>

      <div className="mt-3 overflow-x-auto border border-ui-line bg-ui-panel">
        {!rows ? (
          <div className="grid place-items-center py-12">
            <Loader2 className="h-4 w-4 animate-spin text-[#10B981]" />
          </div>
        ) : filtered.length === 0 ? (
          <p className="px-3 py-12 text-center text-[11px] text-ui-subtle">Aucune ligne pour ce filtre.</p>
        ) : scope === "open" ? (
          <table className="w-full min-w-[900px] border-collapse text-left">
            <thead>
              <tr className="border-b border-ui-line text-[9px] uppercase tracking-[0.14em] text-ui-subtle">
                <th className="px-3 py-2.5 font-semibold">Client</th>
                <th className="px-3 py-2.5 font-semibold">Instrument</th>
                <th className="px-3 py-2.5 font-semibold">Sens</th>
                <th className="px-3 py-2.5 font-semibold">Lots</th>
                <th className="px-3 py-2.5 font-semibold">Entrée</th>
                <th className="px-3 py-2.5 font-semibold">SL / TP</th>
                <th className="px-3 py-2.5 font-semibold">P&amp;L live</th>
                <th className="px-3 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((position) => (
                <TradeRow
                  key={position.id}
                  position={{ ...position, onDone: load }}
                  price={prices[position.symbol] ?? position.entry_price}
                />
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full min-w-[900px] border-collapse text-left">
            <thead>
              <tr className="border-b border-ui-line text-[9px] uppercase tracking-[0.14em] text-ui-subtle">
                <th className="px-3 py-2.5 font-semibold">Client</th>
                <th className="px-3 py-2.5 font-semibold">Instrument</th>
                <th className="px-3 py-2.5 font-semibold">Sens</th>
                <th className="px-3 py-2.5 font-semibold">Lots</th>
                <th className="px-3 py-2.5 font-semibold">{scope === "pending" ? "Déclenchement" : "Entrée"}</th>
                <th className="px-3 py-2.5 font-semibold">{scope === "pending" ? "Prix actuel" : "Sortie"}</th>
                <th className="px-3 py-2.5 font-semibold">{scope === "pending" ? "Type" : "Clôturée le"}</th>
                <th className="px-3 py-2.5 font-semibold">{scope === "pending" ? "Distance" : "Résultat"}</th>
                <th className="px-3 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => {
                const digits = row.digits ?? getInstrument(row.symbol)?.digits ?? 2;
                const current = prices[row.symbol] ?? row.trigger_price ?? row.entry_price;
                const distance = ((current - row.trigger_price) / row.trigger_price) * 100;
                const pnl = row.pnl ?? 0;
                return (
                  <tr key={row.id} className="border-b border-ui-line/60 text-[11.5px] text-ui-body last:border-0">
                    <td className="px-3 py-2">
                      <p className="font-semibold text-ui-strong">{row.client_name}</p>
                      <p className="text-[9px] text-ui-subtle">{row.client_email}</p>
                    </td>
                    <td className="px-3 py-2 font-semibold text-ui-strong">{row.symbol}</td>
                    <td className="px-3 py-2">
                      <Badge tone={row.side === "buy" ? "up" : "down"}>{row.side === "buy" ? "Achat" : "Vente"}</Badge>
                    </td>
                    <td className="tnum px-3 py-2">{row.lots}</td>
                    <td className="tnum px-3 py-2">
                      {formatPrice(scope === "pending" ? row.trigger_price : row.entry_price, digits)}
                      {scope !== "pending" && Number(row.slippage_pips) !== 0 && row.slippage_pips != null && (
                        <span
                          className={`block text-[9px] ${Number(row.slippage_pips) > 0 ? "text-[#F59E0B]" : "text-[#10B981]"}`}
                          title={row.requested_price ? `${t("Prix demandé")} ${formatPrice(row.requested_price, digits)}` : undefined}
                        >
                          {`${t("slippage")} ${Number(row.slippage_pips) > 0 ? "+" : ""}${row.slippage_pips} pip(s)`}
                        </span>
                      )}
                    </td>
                    <td className="tnum px-3 py-2 text-ui-muted">
                      {scope === "pending"
                        ? formatPrice(current, digits)
                        : formatPrice(row.close_price ?? 0, digits)}
                    </td>
                    <td className="px-3 py-2 text-[10.5px] text-ui-muted">
                      {scope === "pending" ? (
                        <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#60A5FA]">
                          {row.order_type === "limit" ? "Limite" : "Stop"}
                        </span>
                      ) : (
                        REASONS[row.close_reason] ?? "Manuel"
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {scope === "pending" ? (
                        <span className="tnum text-[10.5px] text-ui-muted">
                          {distance >= 0 ? "+" : "−"}
                          {Math.abs(distance).toFixed(2)}%
                        </span>
                      ) : (
                        <span className={`tnum font-semibold ${pnl >= 0 ? "text-[#10B981]" : "text-[#EF4444]"}`}>
                          {signed(pnl)}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {scope === "pending" && (
                        <GhostButton
                          className="px-2 py-1 text-[9px]"
                          disabled={busyId === row.id}
                          onClick={() => cancelPending(row)}
                        >
                          Annuler
                        </GhostButton>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <p className="mt-2 text-[10px] text-ui-faint">
        Toute modification crédite ou débite le compte du client, journalise une transaction et lui envoie une
        notification horodatée.
      </p>
    </div>
  );
}