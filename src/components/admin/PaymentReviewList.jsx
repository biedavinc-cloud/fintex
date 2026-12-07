import { useEffect, useState } from "react";
import { Check, Copy, Loader2, ShieldCheck, X } from "lucide-react";
import { payoutFieldLabel } from "@/lib/payouts";
import { t } from "@/i18n/core";
import { toast } from "@/lib/toast";
import { adminPaymentContext, adminReviewPayment, adminVerifyDeposit } from "@/lib/admin-fns";
import { formatMoney } from "@/lib/instruments";
import { formatDateTime } from "@/lib/format";
import { providerLabel } from "@/lib/psp";
import { Badge, DangerButton, GhostButton, PrimaryButton, TextAreaField, TextField } from "@/components/app/ui";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const PAYMENT_TONE = {
  pending: "warn",
  awaiting_review: "info",
  approved: "info",
  completed: "up",
  rejected: "down",
  cancelled: "neutral",
};
export const PAYMENT_LABEL = {
  pending: "En attente",
  awaiting_review: "À valider",
  approved: "Approuvé · à payer",
  completed: "Traité",
  rejected: "Refusé",
  cancelled: "Annulé",
};
const KYC_LABEL = {
  approved: "KYC validé",
  pending: "KYC en revue",
  rejected: "KYC refusé",
  not_started: "KYC non commencé",
};

export const isActionable = (order) =>
  order.type === "deposit" ? ["pending", "awaiting_review"].includes(order.status) : ["pending", "approved"].includes(order.status);

export default function PaymentReviewList({ orders, onReviewed, showClient = true }) {
  const [openId, setOpenId] = useState(null);

  if (!orders.length) {
    return <p className="px-4 py-6 text-center text-[11px] text-[#6B7280]">Aucune opération dans la file.</p>;
  }

  return (
    <>
      {orders.map((order) => (
        <button
          type="button"
          key={order.id}
          onClick={() => setOpenId(order.id)}
          className="flex w-full flex-wrap items-center justify-between gap-2 border-b border-[#1F2937]/70 px-4 py-2.5 text-left last:border-0 hover:bg-[#0B111C]"
        >
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-[11.5px] font-semibold text-[#F9FAFB]">
              <span className={order.type === "deposit" ? "text-[#10B981]" : "text-[#EF4444]"}>
                {order.type === "deposit" ? "Dépôt" : "Retrait"}
              </span>
              <span className="tnum">${formatMoney(order.credited_amount ?? order.amount)}</span>
              <span className="font-normal text-[#6B7280]">{providerLabel(order.provider)}</span>
              {order.first_approved_by && order.status !== "completed" && order.status !== "rejected" && (
                <span className="text-[9.5px] font-normal text-[#C8A96A]">1ʳᵉ validation : {order.first_approved_by}</span>
              )}
            </p>
            <p className="truncate text-[9.5px] text-[#6B7280]">
              {order.reference} · {formatDateTime(order.created_date)}
              {showClient && ` · ${order.client_name} (${order.client_email})`}
              {order.external_ref && ` · réf. client ${order.external_ref}`}
            </p>
            {(order.admin_note || order.internal_note) && (
              <p className="text-[9.5px] text-[#9CA3AF]">Note : {order.admin_note || order.internal_note}</p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {showClient && order.kyc_status !== "approved" && <Badge tone="warn">{KYC_LABEL[order.kyc_status] ?? "KYC"}</Badge>}
            <Badge tone={PAYMENT_TONE[order.status] ?? "neutral"}>{PAYMENT_LABEL[order.status] ?? order.status}</Badge>
            {isActionable(order) && <span className="text-[10px] font-semibold text-[#C8A96A]">Examiner →</span>}
          </div>
        </button>
      ))}

      <Dialog open={!!openId} onOpenChange={(open) => !open && setOpenId(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto border-[#1F2937] bg-[#0B111C] text-[#F9FAFB] sm:max-w-2xl">
          {openId && (
            <ReviewPanel
              key={openId}
              orderId={openId}
              onDone={async () => {
                setOpenId(null);
                await onReviewed();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function ReviewPanel({ orderId, onDone }) {
  const [ctx, setCtx] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [credited, setCredited] = useState("");
  const [payoutRef, setPayoutRef] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [chain, setChain] = useState(null);

  useEffect(() => {
    adminPaymentContext({ data: { orderId } })
      .then((data) => {
        setCtx(data);
        setCredited(String(data.order.first_credited_amount ?? data.order.amount));
        if (data.order.chain_check) setChain({ ...data.order.chain_check, message: "" });
      })
      .catch((err) => setError(err?.message || "Chargement impossible"));
  }, [orderId]);

  if (error) return <p className="py-8 text-center text-[11px] text-[#EF4444]">{error}</p>;
  if (!ctx) {
    return (
      <div className="grid place-items-center py-14">
        <Loader2 className="h-4 w-4 animate-spin text-[#10B981]" />
      </div>
    );
  }

  const { order, client, account, totals, history, checks } = ctx;
  const isDeposit = order.type === "deposit";
  const actionable = isActionable(order);
  const threshold = ctx.dual_approval_threshold;
  const dual = threshold > 0 && Number(order.amount) >= threshold;

  const run = async (payload, success) => {
    setBusy(true);
    try {
      const result = await adminReviewPayment({ data: { orderId: order.id, ...payload } });
      toast.success(result?.pendingSecondApproval ? "Première validation enregistrée : un second membre doit confirmer." : success);
      await onDone();
    } catch (err) {
      toast.error(err?.message || "Action impossible");
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setBusy(true);
    try {
      const result = await adminVerifyDeposit({ data: { orderId: order.id } });
      setChain(result);
      if (result.ok && result.matches) setCredited(String(result.amount));
    } catch (err) {
      toast.error(err?.message || "Vérification impossible");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <DialogHeader>
        <DialogTitle className="flex flex-wrap items-center gap-2 font-display text-[17px] text-[#F9FAFB]">
          <span className={isDeposit ? "text-[#10B981]" : "text-[#EF4444]"}>{isDeposit ? "Dépôt" : "Retrait"}</span>
          <span className="tnum">${formatMoney(order.amount)}</span>
          <Badge tone={PAYMENT_TONE[order.status] ?? "neutral"}>{PAYMENT_LABEL[order.status] ?? order.status}</Badge>
        </DialogTitle>
      </DialogHeader>

      <div className="grid gap-2 sm:grid-cols-2">
        <Panel title="Opération">
          <Row label="Référence" value={order.reference} />
          <Row label="Moyen" value={providerLabel(order.provider)} />
          <Row label="Créée le" value={formatDateTime(order.created_date)} />
          {order.declared_at && <Row label="Paiement déclaré" value={formatDateTime(order.declared_at)} />}
          {order.external_ref && <Row label="Réf. client" value={order.external_ref} mono />}
          {order.destination && <Row label="Destination" value={order.destination} mono />}
          {order.payout_ref && <Row label="Réf. paiement" value={order.payout_ref} mono />}
          {order.credited_amount != null && <Row label="Montant crédité" value={`$${formatMoney(order.credited_amount)}`} />}
          {order.first_approved_by && <Row label="1ʳᵉ validation" value={order.first_approved_by} />}
          {order.approved_by && <Row label="Approuvé par" value={order.approved_by} />}
          {order.reviewed_by && <Row label="Traité par" value={order.reviewed_by} />}
          {order.internal_note && <Row label="Note interne" value={order.internal_note} />}
          {order.admin_note && <Row label="Motif communiqué" value={order.admin_note} />}
        </Panel>
        <Panel title="Client">
          <Row label="Nom" value={client.name} />
          <Row label="E-mail" value={client.email} />
          {client.country && <Row label="Pays" value={client.country} />}
          <Row label="KYC" value={KYC_LABEL[client.kyc_status] ?? client.kyc_status} />
          <Row label="Solde" value={`$${formatMoney(account.balance)}`} />
          {account.bonus_balance > 0 && <Row label="dont bonus" value={`$${formatMoney(account.bonus_balance)}`} />}
          <Row label="Marge utilisée" value={`$${formatMoney(account.used_margin)} · ${account.open_positions} position(s)`} />
          <Row label="Dépôts / retraits" value={`$${formatMoney(totals.deposits)} / $${formatMoney(totals.withdrawals)}`} />
        </Panel>
      </div>

      <Panel title="Contrôles automatiques">
        <div className="grid gap-1 sm:grid-cols-2">
          {checks.map((check) => (
            <p key={check.key} className={`flex items-center gap-1.5 text-[10.5px] ${check.ok ? "text-[#9CA3AF]" : "text-[#F59E0B]"}`}>
              {check.ok ? <Check className="h-3 w-3 text-[#10B981]" /> : <X className="h-3 w-3 text-[#F59E0B]" />}
              {check.label}
            </p>
          ))}
        </div>
        {dual && actionable && (
          <p className="mt-2 text-[10px] text-[#C8A96A]">
            Montant ≥ ${formatMoney(threshold)} : double validation requise par deux membres différents.
          </p>
        )}
      </Panel>

      {!isDeposit && (
        <Panel title="Coordonnées de réception du client">
          {order.payout_details ? (
            <div className="space-y-1">
              {Object.entries(order.payout_details).map(([key, value]) => (
                <CopyRow key={key} label={payoutFieldLabel(order.provider, key)} value={value} />
              ))}
            </div>
          ) : (
            <CopyRow label="Destination" value={order.destination || "—"} />
          )}
        </Panel>
      )}

      {isDeposit && ["usdt_trc20", "izichange_usdt"].includes(order.provider) && order.external_ref && (
        <Panel title="Vérification on-chain (TRON)">
          <div className="flex flex-wrap items-center gap-2">
            <GhostButton className="px-2 py-1" disabled={busy} onClick={verify}>
              <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5" /> Vérifier la transaction</span>
            </GhostButton>
            {chain && (
              <p className={`text-[10.5px] ${chain.ok && chain.matches ? "text-[#10B981]" : "text-[#F59E0B]"}`}>
                {chain.message || (chain.ok ? `${chain.amount} USDT reçus${chain.matches ? "" : " (montant différent)"}` : "")}
              </p>
            )}
          </div>
        </Panel>
      )}

      {history.length > 1 && (
        <Panel title="Historique récent">
          {history
            .filter((row) => row.id !== order.id)
            .slice(0, 8)
            .map((row) => (
              <p key={row.id} className="flex items-center justify-between gap-2 text-[10px] text-[#9CA3AF]">
                <span>
                  <span className={row.type === "deposit" ? "text-[#10B981]" : "text-[#EF4444]"}>
                    {row.type === "deposit" ? "Dépôt" : "Retrait"}
                  </span>{" "}
                  ${formatMoney(row.amount)} · {providerLabel(row.provider)} · {formatDateTime(row.created_date)}
                </span>
                <span>{PAYMENT_LABEL[row.status] ?? row.status}</span>
              </p>
            ))}
        </Panel>
      )}

      {actionable && !rejecting && (
        <div className="space-y-2 border-t border-[#1F2937] pt-3">
          {isDeposit && (
            <TextField
              label="Montant reçu à créditer (USD)"
              type="number"
              step="0.01"
              value={credited}
              onChange={(event) => setCredited(event.target.value)}
              hint="Ajustez si le montant reçu diffère du montant annoncé (frais de réseau, conversion)."
            />
          )}
          {!isDeposit && (order.status === "approved" || !dual) && (
            <TextField
              label="Référence du paiement envoyé"
              value={payoutRef}
              onChange={(event) => setPayoutRef(event.target.value)}
              placeholder="Hash de transaction, identifiant PayPal, référence de virement…"
            />
          )}
          <TextAreaField label="Note interne (facultatif)" value={note} onChange={(event) => setNote(event.target.value)} />
          <div className="flex flex-wrap justify-end gap-2">
            <DangerButton disabled={busy} onClick={() => setRejecting(true)}>
              Refuser
            </DangerButton>
            {isDeposit && (
              <PrimaryButton
                disabled={busy || !(Number(credited) > 0)}
                onClick={() => run({ action: "credit", credited_amount: Number(credited), note: note.trim() || undefined }, "Dépôt crédité")}
              >
                {dual && !order.first_approved_by ? "Valider (1/2)" : "Créditer le compte"}
              </PrimaryButton>
            )}
            {!isDeposit && order.status === "pending" && (dual || !payoutRef.trim()) && (
              <GhostButton
                disabled={busy}
                onClick={() => run({ action: "approve", note: note.trim() || undefined }, "Retrait approuvé")}
              >
                {dual && !order.first_approved_by ? "Approuver (1/2)" : "Approuver"}
              </GhostButton>
            )}
            {!isDeposit && (order.status === "approved" || !dual) && (
              <PrimaryButton
                disabled={busy || payoutRef.trim().length < 3}
                onClick={() => run({ action: "pay", payout_ref: payoutRef.trim() }, "Retrait marqué comme payé")}
              >
                Marquer comme payé
              </PrimaryButton>
            )}
          </div>
        </div>
      )}

      {actionable && rejecting && (
        <div className="space-y-2 border-t border-[#1F2937] pt-3">
          <p className="text-[11px] text-[#9CA3AF]">
            {isDeposit ? "Le dépôt restera non crédité." : "Le montant sera recrédité sur le compte du client."} Le motif est
            communiqué au client.
          </p>
          <TextAreaField
            label="Motif du refus"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Référence introuvable, justificatif manquant…"
          />
          <div className="flex justify-end gap-2">
            <GhostButton onClick={() => setRejecting(false)}>Retour</GhostButton>
            <DangerButton disabled={!note.trim() || busy} onClick={() => run({ action: "reject", note: note.trim() }, "Opération refusée")}>
              Confirmer le refus
            </DangerButton>
          </div>
        </div>
      )}
    </div>
  );
}

function CopyRow({ label, value }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(String(value));
      toast.success("Copié");
    } catch {
      toast.error("Copie impossible");
    }
  };
  return (
    <div className="flex items-center justify-between gap-3 py-0.5 text-[10.5px]">
      <span className="shrink-0 text-[#6B7280]">{label}</span>
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="min-w-0 break-all text-right font-mono text-[10.5px] text-[#F9FAFB]">{value}</span>
        <button
          type="button"
          onClick={copy}
          aria-label={`${t("Copier")} ${label}`}
          className="shrink-0 border border-[#1F2937] p-1 text-[#9CA3AF] hover:text-[#F9FAFB]"
        >
          <Copy className="h-3 w-3" />
        </button>
      </span>
    </div>
  );
}

function Panel({ title, children }) {
  return (
    <section className="border border-[#1F2937] bg-[#111827] px-3 py-2.5">
      <p className="mb-1.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-[#6B7280]">{title}</p>
      {children}
    </section>
  );
}

function Row({ label, value, mono = false }) {
  return (
    <p className="flex items-start justify-between gap-3 py-0.5 text-[10.5px]">
      <span className="shrink-0 text-[#6B7280]">{label}</span>
      <span className={`min-w-0 break-all text-right text-[#E5E7EB] ${mono ? "font-mono text-[10px]" : ""}`}>{value}</span>
    </p>
  );
}
