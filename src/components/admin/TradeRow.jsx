import { useState } from "react";
import { toast } from "@/lib/toast";
import { SlidersHorizontal, X } from "lucide-react";
import { adminClosePosition, adminUpdatePosition } from "@/lib/admin-fns";
import { formatMoney, formatPrice, getInstrument, positionPnl } from "@/lib/instruments";
import { Badge, DangerButton, GhostButton, PrimaryButton, TextField } from "@/components/app/ui";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export default function TradeRow({ position, price }) {
  const [mode, setMode] = useState(null);
  const [closePrice, setClosePrice] = useState(String(price ?? position.entry_price));
  const [entry, setEntry] = useState(String(position.entry_price));
  const [lots, setLots] = useState(String(position.lots));
  const [stopLoss, setStopLoss] = useState(position.stop_loss ? String(position.stop_loss) : "");
  const [takeProfit, setTakeProfit] = useState(position.take_profit ? String(position.take_profit) : "");
  const [adjustment, setAdjustment] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const instrument = getInstrument(position.symbol);
  const digits = position.digits ?? instrument?.digits ?? 2;
  const pnl = price ? positionPnl(position, price) : 0;
  const positive = pnl >= 0;

  const draft = {
    ...position,
    entry_price: Number(entry) || position.entry_price,
    lots: Number(lots) || position.lots,
  };
  const draftPnl = price ? positionPnl(draft, price) : 0;

  const run = async (action, payload) => {
    setBusy(true);
    try {
      await action({ data: payload });
      toast.success("Action appliquée");
      setMode(null);
      await position.onDone?.();
    } catch (error) {
      toast.error(error?.message || "Action impossible");
    } finally {
      setBusy(false);
    }
  };

  return (
    <tr className="border-b border-[#1F2937]/60 text-[11.5px] text-[#D1D5DB] last:border-0">
      <td className="px-3 py-2">
        <p className="font-semibold text-[#F9FAFB]">{position.client_name}</p>
        <p className="text-[9px] text-[#6B7280]">{position.client_email}</p>
      </td>
      <td className="px-3 py-2">
        <span className="font-semibold text-[#F9FAFB]">{position.symbol}</span>
        <span className="ml-1.5 text-[9px] uppercase tracking-[0.1em] text-[#6B7280]">
          {position.account_tier ?? "Prime"}
        </span>
      </td>
      <td className="px-3 py-2">
        <Badge tone={position.side === "buy" ? "up" : "down"}>{position.side === "buy" ? "Achat" : "Vente"}</Badge>
      </td>
      <td className="tnum px-3 py-2">{position.lots}</td>
      <td className="tnum px-3 py-2">{formatPrice(position.entry_price, digits)}</td>
      <td className="tnum px-3 py-2 text-[10.5px] text-[#9CA3AF]">
        {position.stop_loss ? formatPrice(position.stop_loss, digits) : "—"} /{" "}
        {position.take_profit ? formatPrice(position.take_profit, digits) : "—"}
      </td>
      <td className={`tnum px-3 py-2 font-semibold ${positive ? "text-[#10B981]" : "text-[#EF4444]"}`}>
        {price ? `${positive ? "+" : "−"}$${formatMoney(Math.abs(pnl))}` : "—"}
      </td>
      <td className="px-3 py-2 text-right">
        <div className="flex justify-end gap-1">
          <GhostButton className="px-2 py-1" onClick={() => setMode("adjust")} title="Ajuster la position">
            <SlidersHorizontal className="h-3 w-3" />
          </GhostButton>
          <DangerButton className="px-2 py-1" onClick={() => setMode("close")}>
            <X className="h-3 w-3" />
          </DangerButton>
        </div>
      </td>

      <Dialog open={mode === "close"} onOpenChange={(open) => !open && setMode(null)}>
        <DialogContent className="border-[#1F2937] bg-[#0B111C] text-[#F9FAFB]">
          <DialogHeader>
            <DialogTitle className="font-display text-[16px] text-[#F9FAFB]">
              Clôturer {position.symbol} · {position.client_name}
            </DialogTitle>
          </DialogHeader>
          <p className="text-[11px] text-[#9CA3AF]">
            La position est clôturée au prix indiqué, le résultat est crédité sur le compte du client et une
            notification lui est envoyée.
          </p>
          <TextField
            label="Prix de clôture"
            type="number"
            step="0.00001"
            value={closePrice}
            onChange={(event) => setClosePrice(event.target.value)}
          />
          <p className="tnum text-[11px] text-[#6B7280]">
            Résultat estimé :{" "}
            <span className={positionPnl(position, Number(closePrice) || position.entry_price) >= 0 ? "text-[#10B981]" : "text-[#EF4444]"}>
              ${formatMoney(positionPnl(position, Number(closePrice) || position.entry_price))}
            </span>
          </p>
          <div className="mt-2 flex justify-end gap-2">
            <GhostButton onClick={() => setMode(null)}>Annuler</GhostButton>
            <DangerButton
              disabled={busy}
              onClick={() => run(adminClosePosition, { positionId: position.id, price: Number(closePrice) })}
            >
              {busy ? "Clôture…" : "Clôturer la position"}
            </DangerButton>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={mode === "adjust"} onOpenChange={(open) => !open && setMode(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto border-[#1F2937] bg-[#0B111C] text-[#F9FAFB]">
          <DialogHeader>
            <DialogTitle className="font-display text-[16px] text-[#F9FAFB]">
              Ajuster {position.symbol} · {position.client_name}
            </DialogTitle>
          </DialogHeader>
          <p className="text-[10.5px] leading-relaxed text-[#9CA3AF]">
            Modifiez le prix d'entrée ou le volume pour réduire (ou améliorer) le P&L affiché, ou appliquez un
            ajustement de solde motivé. Toute action est notifiée au client.
          </p>

          <div className="grid gap-2 sm:grid-cols-2">
            <TextField label="Prix d'entrée" type="number" step="0.00001" value={entry} onChange={(event) => setEntry(event.target.value)} />
            <TextField label="Volume (lots)" type="number" step="0.01" min="0.01" max="50" value={lots} onChange={(event) => setLots(event.target.value)} />
            <TextField label="Stop-loss" type="number" step="0.00001" value={stopLoss} onChange={(event) => setStopLoss(event.target.value)} />
            <TextField label="Take-profit" type="number" step="0.00001" value={takeProfit} onChange={(event) => setTakeProfit(event.target.value)} />
            <TextField
              label="Ajustement solde ($)"
              type="number"
              step="0.01"
              value={adjustment}
              onChange={(event) => setAdjustment(event.target.value)}
              hint="Négatif pour débiter, positif pour créditer"
            />
            <TextField label="Motif" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Correction desk" />
          </div>

          <div className="mt-1 flex items-center justify-between border border-[#1F2937] bg-[#111827] px-3 py-2">
            <span className="text-[10px] uppercase tracking-[0.12em] text-[#6B7280]">P&L estimé</span>
            <span className={`tnum text-[12px] font-semibold ${draftPnl >= 0 ? "text-[#10B981]" : "text-[#EF4444]"}`}>
              {draftPnl >= 0 ? "+" : "−"}${formatMoney(Math.abs(draftPnl))}
            </span>
          </div>

          <div className="mt-2 flex justify-end gap-2">
            <GhostButton onClick={() => setMode(null)}>Annuler</GhostButton>
            <PrimaryButton
              disabled={busy}
              onClick={() =>
                run(adminUpdatePosition, {
                  positionId: position.id,
                  entry_price: Number(entry) || position.entry_price,
                  lots: Number(lots) || position.lots,
                  stop_loss: stopLoss ? Number(stopLoss) : null,
                  take_profit: takeProfit ? Number(takeProfit) : null,
                  adjustment: Number(adjustment) || 0,
                  note: note || undefined,
                })
              }
            >
              {busy ? "Application…" : "Appliquer"}
            </PrimaryButton>
          </div>
        </DialogContent>
      </Dialog>
    </tr>
  );
}