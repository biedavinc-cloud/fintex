import { useState } from "react";
import { toast } from "sonner";
import { ExternalLink } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { adminReviewKyc } from "@/lib/admin-fns";
import { formatDateTime } from "@/lib/format";
import { Badge, DangerButton, GhostButton, PrimaryButton, TextAreaField } from "@/components/app/ui";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const TONE = { pending: "warn", verified: "up", rejected: "down" };
const LABEL = { pending: "En attente", verified: "Validé", rejected: "Refusé" };

export default function KycReviewList({ docs, onReviewed, compact = false }) {
  const [busyId, setBusyId] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState("");

  const review = async (doc, status, note) => {
    setBusyId(doc.id);
    try {
      await adminReviewKyc({ data: { docId: doc.id, status, note } });
      toast.success(status === "approved" ? "Document validé" : "Document refusé");
      setRejecting(null);
      setReason("");
      await onReviewed();
    } catch (error) {
      toast.error(error?.message || "Action impossible");
    } finally {
      setBusyId(null);
    }
  };

  const open = async (fileUri) => {
    try {
      const { signed_url } = await base44.integrations.Core.CreateFileSignedUrl({ file_uri: fileUri });
      window.open(signed_url, "_blank", "noopener");
    } catch (error) {
      toast.error("Document indisponible");
    }
  };

  if (!docs.length) {
    return <p className="px-4 py-6 text-center text-[11px] text-[#6B7280]">Aucun document dans la file.</p>;
  }

  return (
    <>
      {docs.map((doc) => (
        <div key={doc.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2937]/70 px-4 py-2.5 last:border-0">
          <div className="min-w-0">
            <p className="text-[11.5px] font-semibold text-[#F9FAFB]">
              {doc.doc_type}
              {!compact && <span className="ml-2 font-normal text-[#6B7280]">{doc.client_name}</span>}
            </p>
            <p className="truncate text-[9.5px] text-[#6B7280]">
              {doc.file_name} · {formatDateTime(doc.uploaded_at || doc.created_date)}
              {!compact && ` · ${doc.client_email}`}
            </p>
            {doc.rejection_reason && <p className="text-[9.5px] text-[#EF4444]">Motif : {doc.rejection_reason}</p>}
          </div>
          <div className="flex items-center gap-1.5">
            <Badge tone={TONE[doc.status] ?? "neutral"}>{LABEL[doc.status] ?? doc.status}</Badge>
            <GhostButton className="px-2 py-1" onClick={() => open(doc.file_uri)} aria-label="Ouvrir le document">
              <ExternalLink className="h-3 w-3" />
            </GhostButton>
            {doc.status === "pending" && (
              <>
                <PrimaryButton className="px-2 py-1" disabled={busyId === doc.id} onClick={() => review(doc, "approved")}>
                  Valider
                </PrimaryButton>
                <DangerButton className="px-2 py-1" disabled={busyId === doc.id} onClick={() => setRejecting(doc)}>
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
            <DialogTitle className="font-display text-[16px] text-[#F9FAFB]">Refuser le document</DialogTitle>
          </DialogHeader>
          <TextAreaField
            label="Motif communiqué au client"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Document expiré, photo illisible…"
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