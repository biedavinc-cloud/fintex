import { t } from "@/i18n/core";
import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "@/lib/toast";
import { INSTRUMENTS, formatMoney, formatPrice, getInstrument, positionPnl, requiredMargin } from "@/lib/instruments";
import { bidAsk, formatSpread } from "@/lib/pricing";
import { useLivePrices } from "@/hooks/useLivePrices";
import { useRiskEngine, useTradingState } from "@/hooks/useTradingState";
import { closePosition, updatePositionRisk } from "@/lib/server-fns";
import { formatDateTime } from "@/lib/format";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import { Badge, DangerButton, GhostButton, PrimaryButton, TextField } from "@/components/app/ui";
import ChartPanel from "@/components/terminal/ChartPanel";

export const Route = createFileRoute("/_authed/details-position")({
  validateSearch: (search) => ({ id: typeof search.id === "string" ? search.id : undefined }),
  head: () => ({ meta: [{ title: t("Détails de position · Fintex Capital") }] }),
  component: PositionDetailPage,
});

const ALL = INSTRUMENTS.map((inst) => inst.symbol);

function PositionDetailPage() {
  const { id } = Route.useSearch();
  const { account, open, closed, reload } = useTradingState();
  const prices = useLivePrices(ALL);
  const openMarketPrices = useLivePrices(ALL, { liveOnly: true });
  const position = [...open, ...closed].find((item) => item.id === id);
  const [stopLoss, setStopLoss] = useState("");
  const [takeProfit, setTakeProfit] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setStopLoss(position?.stop_loss ? String(position.stop_loss) : "");
    setTakeProfit(position?.take_profit ? String(position.take_profit) : "");
  }, [position?.id, position?.stop_loss, position?.take_profit]);

  const handleRiskHit = useCallback(
    (hit, reason, exitPrice) => {
      closePosition({ data: { positionId: hit.id, price: exitPrice, reason } })
        .then(() => {
          toast.warning(`${reason === "stop_loss" ? "Stop-loss" : "Take-profit"} atteint · position clôturée`);
          return reload();
        })
        .catch(() => {});
    },
    [reload]
  );

  useRiskEngine(position?.status === "open" ? [position] : [], openMarketPrices, handleRiskHit);

  const saveRisk = async () => {
    if (!position) return;
    setBusy(true);
    try {
      await updatePositionRisk({
        data: {
          positionId: position.id,
          stop_loss: stopLoss ? Number(stopLoss) : null,
          take_profit: takeProfit ? Number(takeProfit) : null,
        },
      });
      await reload();
      toast.success("Niveaux de protection mis à jour");
    } catch (error) {
      toast.error(error?.message || "Mise à jour impossible");
    } finally {
      setBusy(false);
    }
  };

  const closeNow = async () => {
    if (!position) return;
    setBusy(true);
    try {
      const quote = bidAsk(position.symbol, prices[position.symbol] ?? position.entry_price, (account?.tier ?? "Prime").toLowerCase());
      const exit = position.side === "buy" ? quote.bid : quote.ask;
      const result = await closePosition({ data: { positionId: position.id, price: exit, reason: "manual" } });
      await reload();
      toast.success(`Position clôturée · ${result.pnl >= 0 ? "+" : "−"}$${formatMoney(Math.abs(result.pnl))}`);
    } catch (error) {
      toast.error(error?.message || "Clôture impossible");
    } finally {
      setBusy(false);
    }
  };

  if (!position) {
    return (
      <AppShell tier={account?.tier}>
        <PageHeader eyebrow="Trading" title="Détails de position" subtitle="Sélectionnez une position pour voir son détail complet." />
        <Panel title="Positions ouvertes" subtitle={`${open.length} position(s)`} bodyClassName="">
          {open.length === 0 ? (
            <p className="px-4 py-8 text-center text-[11.5px] text-[#6B7280]">
              Aucune position ouverte.{" "}
              <Link to="/terminal" className="text-[#10B981] underline">
                Ouvrir le terminal
              </Link>
            </p>
          ) : (
            open.map((item) => (
              <Link
                key={item.id}
                to="/details-position"
                search={{ id: item.id }}
                className="flex items-center justify-between gap-3 border-b border-[#1F2937]/70 px-4 py-2.5 transition-colors last:border-0 hover:bg-[#151E2D]"
              >
                <div>
                  <p className="text-[11.5px] font-semibold text-[#F9FAFB]">{item.symbol}</p>
                  <p className="text-[9.5px] text-[#6B7280]">
                    {item.side === "buy" ? "Achat" : "Vente"} · {item.lots} lot(s)
                  </p>
                </div>
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#10B981]">Détails →</span>
              </Link>
            ))
          )}
        </Panel>
      </AppShell>
    );
  }

  const instrument = getInstrument(position.symbol);
  const price = prices[position.symbol] ?? position.entry_price;
  const pnl = position.status === "open" ? positionPnl(position, price) : position.pnl ?? 0;
  const margin = requiredMargin(position.symbol, position.lots, position.entry_price);
  const digits = instrument?.digits ?? 2;

  const info = [
    { label: "Instrument", value: `${position.symbol} · ${instrument?.name ?? ""}` },
    { label: "Sens", value: position.side === "buy" ? "Achat (long)" : "Vente (short)" },
    { label: "Volume", value: `${position.lots} lot(s)` },
    { label: "Prix d'entrée", value: formatPrice(position.entry_price, digits) },
    { label: position.status === "open" ? "Prix actuel" : "Prix de clôture", value: formatPrice(position.status === "open" ? price : position.close_price ?? 0, digits) },
    { label: "Marge immobilisée", value: `$${formatMoney(margin)}` },
    { label: "Stop-loss", value: position.stop_loss ? formatPrice(position.stop_loss, digits) : "Non défini" },
    { label: "Take-profit", value: position.take_profit ? formatPrice(position.take_profit, digits) : "Non défini" },
    { label: "Ouverte le", value: formatDateTime(position.opened_at ?? position.created_date) },
    {
      label: position.status === "open" ? "Clôturée le" : "Clôturée le",
      value: position.closed_at ? formatDateTime(position.closed_at) : "—",
    },
  ];

  return (
    <AppShell tier={account?.tier}>
      <PageHeader
        eyebrow="Trading"
        title={`${position.symbol} · ${position.side === "buy" ? "Achat" : "Vente"}`}
        subtitle={`Position ${position.status === "open" ? "ouverte" : "clôturée"} de ${position.lots} lot(s) sur ${instrument?.name ?? position.symbol}.`}
        actions={
          <>
            <Badge tone={position.status === "open" ? "info" : "neutral"}>
              {position.status === "open" ? "Ouverte" : "Clôturée"}
            </Badge>
            <Link
              to="/terminal"
              search={{ symbol: position.symbol }}
              className="border border-[#1F2937] px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#9CA3AF] transition-colors hover:text-[#F9FAFB]"
            >
              Trader
            </Link>
          </>
        }
      />

      <div className="grid gap-3 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-3">
          <ChartPanel instrument={instrument} price={price} height="clamp(320px, 52vh, 600px)" />
          <Panel title="Caractéristiques" bodyClassName="grid grid-cols-2 gap-x-4 gap-y-3 p-4 lg:grid-cols-2">
            {info.map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-2 border-b border-[#1F2937]/60 pb-1.5">
                <span className="text-[10px] text-[#6B7280]">{row.label}</span>
                <span className="tnum text-right text-[11px] font-medium text-[#F9FAFB]">{row.value}</span>
              </div>
            ))}
          </Panel>
        </div>

        <div className="space-y-3">
          <Panel title="Résultat" subtitle={position.status === "open" ? "P&L flottant en temps réel" : "Résultat réalisé"}>
            <p
              className={`tnum text-[30px] font-semibold leading-none ${
                pnl >= 0
                  ? "text-[#10B981] [text-shadow:0_0_20px_rgba(16,185,129,0.4)]"
                  : "text-[#EF4444] [text-shadow:0_0_20px_rgba(239,68,68,0.4)]"
              }`}
            >
              {pnl >= 0 ? "+" : "−"}${formatMoney(Math.abs(pnl))}
            </p>
            <p className="mt-2 text-[10.5px] text-[#6B7280]">
              {position.status === "closed" && position.close_reason
                ? position.close_reason === "stop_loss"
                  ? "Clôturée par stop-loss"
                  : position.close_reason === "take_profit"
                    ? "Clôturée par take-profit"
                    : "Clôturée manuellement"
                : "Variation calculée sur le prix bid/ask"}
            </p>
          </Panel>

          {position.status === "open" && (
            <Panel title="Modifier la protection" subtitle="Stop-loss et take-profit">
              <div className="space-y-3">
                <TextField
                  label={`Stop-loss (prix)`}
                  type="number"
                  step="any"
                  value={stopLoss}
                  onChange={(event) => setStopLoss(event.target.value)}
                  placeholder={formatPrice(price * 0.99, digits)}
                />
                <TextField
                  label={`Take-profit (prix)`}
                  type="number"
                  step="any"
                  value={takeProfit}
                  onChange={(event) => setTakeProfit(event.target.value)}
                  placeholder={formatPrice(price * 1.01, digits)}
                />
                <PrimaryButton className="w-full" disabled={busy} onClick={saveRisk}>
                  {busy ? "Enregistrement…" : "Enregistrer les niveaux"}
                </PrimaryButton>
                <DangerButton className="w-full" disabled={busy} onClick={closeNow}>
                  Clôturer au marché
                </DangerButton>
              </div>
            </Panel>
          )}

          <Panel title="Gestion du risque" subtitle="Impact estimé">
            <div className="space-y-2">
              {[
                { label: "Valeur du pip", value: `$${formatMoney((instrument?.pipValue ?? 0) * position.lots)}` },
                { label: "Spread actuel", value: formatSpread(position.symbol, account?.tier, prices[position.symbol]) },
                { label: "Commission (aller-retour)", value: `$${formatMoney(Number(position.commission ?? 0))}` },
                { label: "Swaps cumulés", value: `${Number(position.swap ?? 0) > 0 ? "−" : ""}$${formatMoney(Math.abs(Number(position.swap ?? 0)))}` },
                { label: "Marge immobilisée", value: `$${formatMoney(margin)}` },
                {
                  label: "Risque au stop-loss",
                  value: position.stop_loss
                    ? `$${formatMoney(Math.abs((position.stop_loss - position.entry_price) / (instrument?.pipSize || 1)) * (instrument?.pipValue ?? 0) * position.lots)}`
                    : "—",
                },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between">
                  <span className="text-[10.5px] text-[#6B7280]">{row.label}</span>
                  <span className="tnum text-[11px] text-[#D1D5DB]">{row.value}</span>
                </div>
              ))}
              <GhostButton className="mt-1 w-full" onClick={saveRisk} disabled={busy}>
                Actualiser
              </GhostButton>
            </div>
          </Panel>
        </div>
      </div>
    </AppShell>
  );
}