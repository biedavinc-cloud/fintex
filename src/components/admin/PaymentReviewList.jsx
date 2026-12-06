import { useState } from "react";
import { toast } from "sonner";
import { adminReviewPayment } from "@/lib/admin-fns";
import { formatMoney } from "@/lib/instruments";
import { formatDateTime } from "@/lib/format";
import { providerLabel } from "@/lib/psp";
import { Badge, DangerButton, GhostButton, PrimaryButton, TextAreaField } from "@/components/app/ui";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const TONE = { pending: "warn", awaiting_review: "info", completed: "up", rejected: "down", cancelled: "neutral" };
const LABEL = {
  pending: "En attente",
  awaiting_review: "À valider",
  completed: "Traité",
  rejected: "Refusé",
  cancelled: "Annulé",
};

export default function PaymentReviewList({ orders, onReviewed, showClient = true }) {
  const [busyId, setBusyId] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState("");

  const review = async (order, status, note) => {
    setBusyId(order.id);
    try {
      await adminReviewPayment({ data: { orderId: order.id, status, note } });
      toast.success(status === "completed" ? "Opération validée" : "Opération refusée");
      setRejecting(null);
      setReason("");
      await onReviewed();
    } catch (error) {
      toast.error(error?.message || "Action impossible");
    } finally {
      setBusyId(null);
    }
  };

  if (!orders.length) {
    return <p className="px-4 py-6 text-center text-[11px] text-[#6B7280]">Aucune opération dans la file.</p>;
  }

  return (
    <>
      {orders.map((order) => (
        <div key={order.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2937]/70 px-4 py-2.5 last:border-0">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[11.5px] font-semibold text-[#F9FAFB]">
              <span className={order.type === "deposit" ? "text-[#10B981]" : "text-[#EF4444]"}>
                {order.type === "deposit" ? "Dépôt" : "Retrait"}
              </span>
              <span className="tnum">${formatMoney(order.amount)}</span>
              <span className="font-normal text-[#6B7280]">{providerLabel(order.provider)}</span>
            </p>
            <p className="truncate text-[9.5px] text-[#6B7280]">
              {order.reference} · {formatDateTime(order.created_date)}
              {showClient && ` · ${order.client_name} (${order.client_email})`}
              {order.external_ref && ` · réf. client ${order.external_ref}`}
            </p>
            {order.destination && <p className="truncate text-[9.5px] text-[#6B7280]">Destination : {order.destination}</p>}
            {order.admin_note && <p className="text-[9.5px] text-[#9CA3AF]">Note : {order.admin_note}</p>}
          </div>
          <div className="flex items-center gap-1.5">
            <Badge tone={TONE[order.status] ?? "neutral"}>{LABEL[order.status] ?? order.status}</Badge>
            {["pending", "awaiting_review"].includes(order.status) && (
              <>
                <PrimaryButton className="px-2 py-1" disabled={busyId === order.id} onClick={() => review(order, "completed")}>
                  Valider
                </PrimaryButton>
                <DangerButton className="px-2 py-1" disabled={busyId === order.id} onClick={() => setRejecting(order)}>
                  Refuser
                </DangerButton>
              </>
            )}
          </div>
        </div>
      ))}

      <Dialog open={!!rejecting} onOpenChange={(open) => !open && setRejecting(null)}>
        <DialogContent className="border-[#1F2937] bg-[#0B111C] text-[#F9FAFB]">
          <DialogHeader>
            <DialogTitle className="font-display text-[16px] text-[#F9FAFB]">Refuser l'opération</DialogTitle>
          </DialogHeader>
          <p className="text-[11px] text-[#9CA3AF]">
            {rejecting?.type === "withdrawal"
              ? "Le montant sera recrédité sur le compte du client."
              : "Le dépôt restera non crédité."}
          </p>
          <TextAreaField
            label="Motif"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Référence introuvable, justificatif manquant…"
          />
          <div className="mt-2 flex justify-end gap-2">
            <GhostButton onClick={() => setRejecting(null)}>Annuler</GhostButton>
            <DangerButton
              disabled={!reason.trim() || busyId === rejecting?.id}
              onClick={() => rejecting && review(rejecting, "rejected", reason.trim())}
            >
              Confirmer le refus
            </DangerButton>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}