import { useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { CheckCircle2, Clock, FileCheck2, ShieldAlert, Upload, XCircle } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { submitKycDocument } from "@/lib/onboarding-fns";
import { useOnboarding } from "@/hooks/useOnboarding";
import { formatDateTime } from "@/lib/format";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import { Badge, GhostButton, PrimaryButton, SelectField, TextField } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/verification-kyc")({
  head: () => ({ meta: [{ title: "Vérification KYC · Fintex Capital" }] }),
  component: KycPage,
});

const DOC_TYPES = ["Passeport", "Emirates ID", "Justificatif de domicile", "Autre"];

const STAGES = [
  { key: "submitted", label: "Dossier soumis", detail: "Documents reçus" },
  { key: "review", label: "Contrôle conformité", detail: "Sous 24 h ouvrées" },
  { key: "done", label: "Compte vérifié", detail: "Retraits débloqués" },
];

const STATUS = {
  pending: { tone: "warn", label: "En vérification" },
  verified: { tone: "up", label: "Validé" },
  rejected: { tone: "down", label: "Refusé" },
};

function KycPage() {
  const { state, loading, reload } = useOnboarding();
  const [docType, setDocType] = useState(DOC_TYPES[0]);
  const [idNumber, setIdNumber] = useState(state?.profile?.id_number || "");
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef(null);

  const profile = state?.profile;
  const docs = state?.docs ?? [];
  const kycStatus = profile?.kyc_status ?? "not_started";
  const stageIndex = kycStatus === "approved" ? 2 : kycStatus === "not_started" ? -1 : 1;

  const upload = async () => {
    setError("");
    if (!file) {
      setError("Sélectionnez un document (photo ou PDF).");
      return;
    }
    setBusy(true);
    try {
      const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
      await submitKycDocument({ data: { doc_type: docType, file_uri, file_name: file.name, id_number: idNumber || undefined } });
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      await reload();
      toast.success("Document transmis au desk conformité");
    } catch (err) {
      setError(err?.message || "Envoi impossible");
    } finally {
      setBusy(false);
    }
  };

  const openDoc = async (doc) => {
    try {
      const { signed_url } = await base44.integrations.Core.CreateFileSignedUrl({ file_uri: doc.file_uri });
      window.open(signed_url, "_blank", "noopener");
    } catch (err) {
      toast.error("Document indisponible");
    }
  };

  const removeDoc = async (doc) => {
    try {
      await base44.entities.KycDocument.delete(doc.id);
      await reload();
      toast.success("Document supprimé");
    } catch (err) {
      toast.error(err?.message || "Suppression impossible");
    }
  };

  return (
    <AppShell tier={state?.account?.tier}>
      <PageHeader
        eyebrow="Conformité"
        title="Vérification KYC"
        subtitle="Transmettez une pièce d'identité officielle et suivez l'avancement de votre dossier."
        actions={
          <Badge tone={STATUS[kycStatus === "approved" ? "verified" : kycStatus === "rejected" ? "rejected" : "pending"]?.tone ?? "neutral"}>
            {kycStatus === "approved"
              ? "Dossier validé"
              : kycStatus === "rejected"
                ? "Action requise"
                : kycStatus === "pending"
                  ? "En vérification"
                  : "Non soumis"}
          </Badge>
        }
      />

      <div className="grid gap-3 lg:grid-cols-[1.25fr_1fr]">
        <Panel title="Avancement du dossier" subtitle="Traitement par le desk conformité" bodyClassName="">
          <div className="grid gap-2 p-4 sm:grid-cols-3">
            {STAGES.map((stage, index) => {
              const done = index <= stageIndex;
              const Icon = index < stageIndex ? CheckCircle2 : index === stageIndex ? Clock : ShieldAlert;
              return (
                <div
                  key={stage.key}
                  className={`border px-3 py-2.5 ${
                    done ? "border-[#10B981]/40 bg-[#10B981]/5" : "border-[#1F2937] bg-[#0B111C]"
                  }`}
                >
                  <Icon className={`h-4 w-4 ${done ? "text-[#10B981]" : "text-[#4B5563]"}`} />
                  <p className="mt-1.5 text-[11px] font-semibold text-[#F9FAFB]">{stage.label}</p>
                  <p className="text-[9.5px] text-[#6B7280]">{stage.detail}</p>
                </div>
              );
            })}
          </div>

          {kycStatus === "rejected" && (
            <div className="border-t border-[#EF4444]/30 bg-[#EF4444]/10 px-4 py-2.5">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#EF4444]">
                <XCircle className="h-3.5 w-3.5" /> Document refusé
              </p>
              <p className="mt-0.5 text-[10.5px] text-[#D1D5DB]">
                {profile?.kyc_note || "Merci de transmettre une pièce lisible, non expirée et en couleur."}
              </p>
            </div>
          )}

          <div className="border-t border-[#1F2937]">
            <p className="px-4 pt-3 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">
              Documents transmis
            </p>
            {loading ? (
              <p className="px-4 py-5 text-center text-[11px] text-[#6B7280]">Chargement…</p>
            ) : docs.length === 0 ? (
              <p className="px-4 py-6 text-center text-[11px] text-[#6B7280]">Aucun document pour le moment.</p>
            ) : (
              docs.map((doc) => {
                const status = STATUS[doc.status] ?? STATUS.pending;
                return (
                  <div key={doc.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2937]/70 px-4 py-2.5 last:border-0">
                    <div className="flex min-w-0 items-center gap-2">
                      <FileCheck2 className="h-3.5 w-3.5 shrink-0 text-[#6B7280]" />
                      <div className="min-w-0">
                        <p className="truncate text-[11.5px] text-[#F9FAFB]">{doc.doc_type}</p>
                        <p className="truncate text-[9.5px] text-[#6B7280]">
                          {doc.file_name} · {formatDateTime(doc.uploaded_at ?? doc.created_date)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge tone={status.tone}>{status.label}</Badge>
                      <GhostButton className="px-2 py-1 text-[9px]" onClick={() => openDoc(doc)}>Voir</GhostButton>
                      {doc.status !== "verified" && (
                        <button
                          type="button"
                          onClick={() => removeDoc(doc)}
                          className="border border-[#1F2937] px-2 py-1 text-[9px] font-semibold uppercase text-[#9CA3AF] hover:text-[#EF4444]"
                        >
                          Suppr.
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Panel>

        <div className="space-y-3">
          <Panel title="Ajouter un document" subtitle="Stockage privé et chiffré">
            <div className="space-y-3">
              <SelectField label="Type de document" value={docType} onChange={(event) => setDocType(event.target.value)}>
                {DOC_TYPES.map((type) => (
                  <option key={type} value={type}>{type}</option>
                ))}
              </SelectField>
              <TextField
                label="Numéro du document"
                value={idNumber}
                onChange={(event) => setIdNumber(event.target.value)}
                placeholder="Optionnel"
              />
              <label className="flex cursor-pointer flex-col items-center justify-center gap-1 border border-dashed border-[#374151] bg-[#0B111C] px-3 py-5 text-center hover:border-[#10B981]/50">
                <Upload className="h-4 w-4 text-[#10B981]" />
                <span className="text-[11px] font-semibold text-[#F9FAFB]">{file ? file.name : "Photo ou PDF"}</span>
                <span className="text-[9px] text-[#6B7280]">JPG, PNG ou PDF · 10 Mo max</span>
                <input
                  ref={inputRef}
                  type="file"
                  accept="image/*,application/pdf"
                  className="hidden"
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                />
              </label>
              {error && <p className="text-[11px] text-[#EF4444]">{error}</p>}
              <PrimaryButton className="w-full" onClick={upload} disabled={busy}>
                {busy ? "Transmission…" : "Transmettre"}
              </PrimaryButton>
            </div>
          </Panel>

          <Panel title="Pièces acceptées" subtitle="Pour une validation rapide">
            <ul className="space-y-1.5 text-[10.5px] leading-relaxed text-[#9CA3AF]">
              <li>• Passeport ou Emirates ID en cours de validité</li>
              <li>• Photo nette, en couleur, quatre coins visibles</li>
              <li>• Justificatif de domicile de moins de 3 mois si demandé</li>
              <li>• Le nom doit correspondre au titulaire du compte</li>
            </ul>
            <p className="mt-2 text-[10px] text-[#6B7280]">
              Besoin d'aide ?{" "}
              <Link to="/contact-support" className="text-[#10B981] hover:underline">Contacter le desk</Link>
            </p>
          </Panel>
        </div>
      </div>
    </AppShell>
  );
}