import { useRef, useState } from "react";
import { toast } from "@/lib/toast";
import { ArrowRight, FileCheck2, Upload } from "lucide-react";
import { db } from "@/api/client";
import { skipKyc, submitKycDocument } from "@/lib/onboarding-fns";
import { Badge, GhostButton, PrimaryButton, SelectField, TextField } from "@/components/app/ui";

const DOC_TYPES = ["Carte d'identité nationale", "Passeport", "Permis de conduire", "Titre de séjour", "Justificatif de domicile", "Autre"];

const STATUS_LABEL = {
  pending: { tone: "warn", label: "En vérification" },
  verified: { tone: "up", label: "Validé" },
  rejected: { tone: "down", label: "Refusé" },
};

export default function KycStep({ state, onSaved, onNext }) {
  const [docType, setDocType] = useState(DOC_TYPES[0]);
  const [idNumber, setIdNumber] = useState(state.profile?.id_number || "");
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef(null);

  const docs = state.docs ?? [];
  const submitted = state.profile?.kyc_status && state.profile.kyc_status !== "not_started";

  const upload = async () => {
    setError("");
    if (!file) {
      setError("Sélectionnez un document (photo ou PDF).");
      return;
    }
    setBusy(true);
    try {
      const { file_uri } = await db.files.upload({ file });
      await submitKycDocument({
        data: { doc_type: docType, file_uri, file_name: file.name.slice(0, 160), id_number: idNumber || undefined },
      });
      toast.success("Document transmis au desk conformité");
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      await onSaved();
    } catch (err) {
      setError(err?.message || "Envoi impossible");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#10B981]">Étape 2 · Vérification</p>
      <h1 className="mt-2 font-display text-[26px] font-bold leading-tight text-ui-strong">Vérification d'identité (KYC)</h1>
      <p className="mt-2 max-w-[600px] text-[12px] leading-relaxed text-ui-muted">
        Une pièce d'identité officielle en cours de validité suffit. Un justificatif de domicile peut être demandé pour
        les retraits. Vos documents sont stockés de façon privée et lus uniquement par le desk conformité.
      </p>

      {docs.length > 0 && (
        <div className="mt-5 border border-ui-line bg-ui-panel">
          <p className="border-b border-ui-line px-4 py-2 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">
            Documents transmis
          </p>
          {docs.map((doc) => {
            const status = STATUS_LABEL[doc.status] ?? STATUS_LABEL.pending;
            return (
              <div key={doc.id} className="flex items-center justify-between gap-3 border-b border-ui-line/70 px-4 py-2.5 last:border-0">
                <div className="flex min-w-0 items-center gap-2">
                  <FileCheck2 className="h-3.5 w-3.5 shrink-0 text-ui-subtle" />
                  <div className="min-w-0">
                    <p className="truncate text-[11.5px] text-ui-strong">{doc.doc_type}</p>
                    <p className="truncate text-[9.5px] text-ui-subtle">{doc.file_name}</p>
                  </div>
                </div>
                <Badge tone={status.tone}>{status.label}</Badge>
              </div>
            );
          })}
        </div>
      )}

      {state.profile?.kyc_status === "rejected" && (
        <p className="mt-4 border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-[11px] text-[#EF4444]">
          Document refusé : {state.profile.kyc_note || "veuillez transmettre une pièce lisible et non expirée."}
        </p>
      )}

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <SelectField label="Type de document" value={docType} onChange={(event) => setDocType(event.target.value)}>
          {DOC_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
        </SelectField>
        <TextField label="Numéro du document" value={idNumber} onChange={(event) => setIdNumber(event.target.value)} placeholder="Optionnel" />
      </div>

      <label className="mt-3 flex cursor-pointer flex-col items-center justify-center gap-1.5 border border-dashed border-ui-line2 bg-ui-inset px-4 py-6 text-center transition-colors hover:border-[#10B981]/50">
        <Upload className="h-4 w-4 text-[#10B981]" />
        <span className="text-[11.5px] font-semibold text-ui-strong">
          {file ? file.name : "Déposer une photo ou un PDF"}
        </span>
        <span className="text-[9.5px] text-ui-subtle">JPG, PNG ou PDF · 10 Mo maximum</span>
        <input
          ref={inputRef}
          type="file"
          accept="image/*,application/pdf"
          className="hidden"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
      </label>

      {error && <p className="mt-3 text-[11px] text-[#EF4444]">{error}</p>}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <PrimaryButton type="button" onClick={upload} disabled={busy}>
          {busy ? "Transmission…" : "Transmettre le document"}
        </PrimaryButton>
        {submitted ? (
          <GhostButton type="button" onClick={onNext} className="inline-flex items-center gap-2">
            Continuer vers le questionnaire <ArrowRight className="h-3.5 w-3.5" />
          </GhostButton>
        ) : (
          <GhostButton
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await skipKyc();
                onNext();
              } catch (err) {
                setError(err?.message || "Action impossible");
              } finally {
                setBusy(false);
              }
            }}
            className="inline-flex items-center gap-2"
          >
            Faire plus tard <ArrowRight className="h-3.5 w-3.5" />
          </GhostButton>
        )}
        <p className="text-[10px] text-ui-subtle">
          {submitted
            ? "Vérification sous 24 h ouvrées · vous pouvez continuer pendant l'examen."
            : "Vous pouvez déposer et trader sans attendre : la vérification sera exigée avant votre premier retrait."}
        </p>
      </div>
    </div>
  );
}