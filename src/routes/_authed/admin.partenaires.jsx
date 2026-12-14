import { t, uiLocale } from "@/i18n/core";
import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Download, Loader2, RefreshCw, X } from "lucide-react";
import { toast } from "@/lib/toast";
import { downloadCsv } from "@/lib/csv";
import { formatMoney } from "@/lib/instruments";
import { DOC_STATUS, FLAG_LABELS, KYB_DOCUMENTS, PARTNER_STATUS, REFERRAL_STATUS, WITHDRAWAL_STATUS, monthOf } from "@/lib/partners";
import { db } from "@/api/client";
import {
  adminCloseMonth,
  adminCommissionReport,
  adminDecideAdjustment,
  adminDecideConfig,
  adminDecidePartner,
  adminMoveWithdrawal,
  adminPartnerDetail,
  adminPartnerJournal,
  adminPartnerQueues,
  adminPartnersOverview,
  adminProposeConfig,
  adminRequestAdjustment,
  adminReviewPartnerDocument,
  adminReviewReferral,
  adminUpdatePartner,
  adminValidateMonth,
  adminVerifyBeneficiary,
} from "@/lib/partners-admin-fns";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatCard from "@/components/app/StatCard";
import { Badge, DangerButton, GhostButton, PrimaryButton, SelectField, TextField } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/admin/partenaires")({
  head: () => ({ meta: [{ title: t("Partenaires CPA · Back-office Fintex") }] }),
  component: PartnersAdmin,
});

const usd = (value) => `${Number(value) < 0 ? "−" : ""}$${formatMoney(Math.abs(Number(value) || 0))}`;
const fmtDate = (value) => (value ? new Date(value).toLocaleString(uiLocale(), { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
const fmtMonth = (value) => (value ? new Date(`${value}T00:00:00Z`).toLocaleDateString(uiLocale(), { month: "long", year: "numeric", timeZone: "UTC" }) : "—");
const STATUS_TONE = { pending: "warn", active: "up", suspended: "down", rejected: "neutral" };
const REF_TONE = { attributed: "info", review: "warn", qualified: "up", rejected: "down", reversed: "down" };
const WD_TONE = { pending: "info", under_review: "warn", approved: "info", processing: "warn", paid: "up", rejected: "down" };
const MONTH_STATUS = { open: "En cours", closed: "En validation", validated: "Validé" };
const APPLICATION_LABELS = {
  entity_type: "Statut",
  registration_number: "N° d'immatriculation",
  incorporation_country: "Pays d'immatriculation",
  registered_address: "Siège",
  beneficial_owners: "Bénéficiaires effectifs",
  pep: "PPE",
  kind: "Type",
  company: "Société", website: "Site web", channels: "Canaux de promotion", audience: "Audience", country: "Pays", master_code: "Master IB demandé" };
const th = "py-2 pr-3 text-left text-[9.5px] font-semibold uppercase tracking-[0.12em] text-ui-subtle";
const td = "py-2 pr-3 align-top";

function ask(message) {
  // eslint-disable-next-line no-alert
  return window.prompt(t(message)) ?? null;
}

async function run(action, success) {
  try {
    const result = await action();
    if (success) toast.success(t(success));
    return result ?? true;
  } catch (error) {
    toast.error(error?.message || t("Action impossible"));
    return null;
  }
}

function Table({ head, children, min = 640 }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[11.5px]" style={{ minWidth: min }}>
        <thead>
          <tr className="border-b border-ui-line">
            {head.map((label) => (
              <th key={label} className={th}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Empty({ cols, text = "Rien à traiter." }) {
  return (
    <tr>
      <td colSpan={cols} className="py-5 text-center text-ui-subtle">
        {text}
      </td>
    </tr>
  );
}

// ── partner file ────────────────────────────────────────────────────────────────────────────────────────
function PartnerFile({ id, onClose, onChanged, staffRole }) {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [adj, setAdj] = useState({ amount: "", bucket: "available", reason: "", reference: "", clientEmail: "" });
  const load = useCallback(async () => {
    const result = await run(() => adminPartnerDetail({ data: { id } }));
    if (!result) return;
    setData(result);
    const p = result.partner;
    setForm({ kind: p.kind, parent_code: p.parent_code ?? "", can_recruit: p.can_recruit, master_share_pct: p.master_share_pct, eligible: p.eligible, eligibility_note: p.eligibility_note ?? "" });
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);
  const refresh = async () => {
    await load();
    onChanged();
  };
  if (!data || !form) {
    return (
      <Panel title="Dossier partenaire">
        <Loader2 className="h-4 w-4 animate-spin text-ui-subtle" />
      </Panel>
    );
  }
  const p = data.partner;
  const canAdmin = ["admin", "super_admin"].includes(staffRole);
  const canCompliance = ["admin", "super_admin", "compliance"].includes(staffRole);
  const canFinance = ["admin", "super_admin", "finance"].includes(staffRole);
  const decide = async (action) => {
    const note = action === "approve" || action === "reactivate" ? "" : ask("Motif (communiqué au partenaire) :");
    if (note === null) return;
    if (await run(() => adminDecidePartner({ data: { id, action, note } }), "Décision enregistrée")) refresh();
  };
  const reviewDoc = async (docId, approve) => {
    const note = approve ? "" : ask("Motif du refus (communiqué au partenaire) :");
    if (note === null || (!approve && !note)) return;
    if (await run(() => adminReviewPartnerDocument({ data: { id: docId, approve, ...(note ? { note } : {}) } }), approve ? "Document validé" : "Document refusé")) refresh();
  };
  const save = async () => {
    const payload = { id, kind: form.kind, parent_code: form.parent_code.trim() || null, can_recruit: form.can_recruit, master_share_pct: Number(form.master_share_pct) || 0, eligible: form.eligible, ...(form.eligibility_note ? { eligibility_note: form.eligibility_note } : {}) };
    if (await run(() => adminUpdatePartner({ data: payload }), "Partenaire mis à jour")) refresh();
  };
  const verify = async (verify) => {
    const note = verify ? "" : ask("Motif du refus :");
    if (note === null) return;
    if (await run(() => adminVerifyBeneficiary({ data: { id, verify, note } }), verify ? "Compte bénéficiaire vérifié" : "Compte bénéficiaire refusé")) refresh();
  };
  const validate = async (month) => {
    if (await run(() => adminValidateMonth({ data: { partnerId: id, month } }), "Relevé validé")) refresh();
  };
  const requestAdj = async (event) => {
    event.preventDefault();
    const payload = { partnerId: id, amount: Number(adj.amount), bucket: adj.bucket, reason: adj.reason, reference: adj.reference, ...(adj.clientEmail ? { clientEmail: adj.clientEmail } : {}) };
    if (await run(() => adminRequestAdjustment({ data: payload }), "Ajustement soumis à approbation")) {
      setAdj({ amount: "", bucket: "available", reason: "", reference: "", clientEmail: "" });
      refresh();
    }
  };
  const b = p.beneficiary;
  return (
    <Panel
      title={`Dossier ${p.code}`}
      subtitle={`${p.full_name ?? ""} · ${p.email}`}
      actions={
        <button type="button" onClick={onClose} className="text-ui-subtle hover:text-ui-strong" aria-label={t("Fermer")}>
          <X className="h-4 w-4" />
        </button>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={STATUS_TONE[p.status]}>{PARTNER_STATUS[p.status]}</Badge>
          {!p.eligible && <Badge tone="down">Commissions suspendues</Badge>}
          {p.can_recruit && <Badge tone="info">Master IB</Badge>}
          {p.parent_code && <Badge tone="neutral">{`Sub-IB de ${p.parent_code}`}</Badge>}
          <span className="text-[10.5px] text-ui-subtle">{`${p.clicks} clic(s) · inscrit le ${fmtDate(p.created_at)}`}</span>
        </div>
        {canCompliance && (
          <div className="flex flex-wrap gap-2">
            {p.status === "pending" && <PrimaryButton onClick={() => decide("approve")}>Approuver</PrimaryButton>}
            {p.status === "pending" && <DangerButton onClick={() => decide("reject")}>Refuser</DangerButton>}
            {p.status === "active" && <DangerButton onClick={() => decide("suspend")}>Suspendre</DangerButton>}
            {["suspended", "rejected"].includes(p.status) && <GhostButton onClick={() => decide("reactivate")}>Réactiver</GhostButton>}
          </div>
        )}
        <div className="grid gap-2 text-[11px] text-ui-muted sm:grid-cols-2">
          {Object.entries(p.application ?? {})
            .filter(([key, value]) => value && !["applied_at", "terms_accepted_at", "sanctions_confirmed", "marketing_confirmed"].includes(key))
            .map(([key, value]) => (
              <p key={key}>
                <span className="text-ui-subtle">{APPLICATION_LABELS[key] ?? key}</span> ·{" "}
                {key === "kind"
                  ? value === "affiliate"
                    ? t("Affilié")
                    : "IB"
                  : key === "entity_type"
                    ? value === "company"
                      ? t("Société")
                      : t("Particulier")
                    : key === "pep"
                      ? value === "yes"
                        ? t("Oui — vérification renforcée")
                        : t("Non")
                      : String(value)}
              </p>
            ))}
        </div>

        <div className="border border-ui-line p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">{data.kyb.entityType === "company" ? "KYC / KYB" : "KYC"}</p>
            <Badge tone={data.kyb.ready ? "up" : "warn"}>{data.kyb.ready ? "Dossier complet" : "Dossier incomplet"}</Badge>
          </div>
          <p className="text-[11.5px] text-ui-muted">
            {t("KYC du demandeur")} :{" "}
            <Badge tone={{ approved: "up", pending: "warn", rejected: "down" }[data.kyb.kycStatus] ?? "neutral"}>{{ approved: "Validé", pending: "En vérification", rejected: "Refusé" }[data.kyb.kycStatus] ?? "Non soumis"}</Badge>
            <span className="ml-2 text-[10.5px] text-ui-subtle">{t("à valider dans Vérifications KYC")}</span>
          </p>
          {data.kyb.entityType === "company" && (
            <div className="mt-2 space-y-1.5">
              {KYB_DOCUMENTS.map((doc) => {
                const current = data.kyb.latest[doc.id];
                return (
                  <div key={doc.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-ui-line/60 pt-1.5 text-[11px]">
                    <span className="text-ui-strong">
                      {t(doc.label)} {doc.required ? "" : <span className="text-ui-subtle">{t("(facultatif)")}</span>}
                    </span>
                    {current ? (
                      <span className="flex items-center gap-1.5">
                        <button type="button" className="text-[#C8A96A] underline" onClick={() => window.open(db.files.url({ file_uri: current.file_uri }).signed_url, "_blank", "noopener")}>
                          {current.file_name}
                        </button>
                        <Badge tone={{ approved: "up", pending: "warn", rejected: "down" }[current.status]}>{DOC_STATUS[current.status]}</Badge>
                        {canCompliance && current.status === "pending" && (
                          <>
                            <GhostButton className="px-2 py-0.5" onClick={() => reviewDoc(current.id, true)}>
                              Valider
                            </GhostButton>
                            <DangerButton className="px-2 py-0.5" onClick={() => reviewDoc(current.id, false)}>
                              Refuser
                            </DangerButton>
                          </>
                        )}
                      </span>
                    ) : (
                      <span className="text-ui-subtle">{t("Non fourni")}</span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
          <StatCard label="Estimée" value={usd(data.wallet.estimated)} />
          <StatCard label="En validation" value={usd(data.wallet.pending)} />
          <StatCard label="Disponible" value={usd(data.wallet.available)} tone="up" />
          <StatCard label="En paiement" value={usd(data.wallet.processing)} />
          <StatCard label="Payée" value={usd(data.wallet.paid)} />
        </div>

        <div className="border border-ui-line p-3">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Paramètres partenaire</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <SelectField label="Type" value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value })} disabled={!canAdmin}>
              <option value="ib">IB</option>
              <option value="affiliate">Affilié</option>
            </SelectField>
            <TextField label="Code du Master IB" value={form.parent_code} onChange={(event) => setForm({ ...form, parent_code: event.target.value.toUpperCase() })} disabled={!canAdmin} maxLength={16} />
            <TextField label="Part Master IB (%)" type="number" min={0} max={100} value={form.master_share_pct} onChange={(event) => setForm({ ...form, master_share_pct: event.target.value })} disabled={!canAdmin || !form.parent_code} hint="Prélevée sur la commission du Sub-IB" />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-4 text-[11.5px] text-ui-muted">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.can_recruit} onChange={(event) => setForm({ ...form, can_recruit: event.target.checked })} disabled={!canAdmin} /> Autorisé à recruter des Sub-IB
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.eligible} onChange={(event) => setForm({ ...form, eligible: event.target.checked })} disabled={!canAdmin} /> Éligible aux commissions
            </label>
          </div>
          {!form.eligible && (
            <div className="mt-3">
              <TextField label="Motif de suspension des commissions" value={form.eligibility_note} onChange={(event) => setForm({ ...form, eligibility_note: event.target.value })} disabled={!canAdmin} maxLength={300} />
            </div>
          )}
          {canAdmin && (
            <PrimaryButton className="mt-3" onClick={save}>
              Enregistrer
            </PrimaryButton>
          )}
        </div>

        <div className="border border-ui-line p-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Compte bénéficiaire</p>
            <Badge tone={{ verified: "up", pending: "warn", rejected: "down" }[p.beneficiary_status] ?? "neutral"}>{{ none: "Aucun", pending: "À vérifier", verified: "Vérifié", rejected: "Refusé" }[p.beneficiary_status]}</Badge>
          </div>
          {b ? (
            <p className="tnum break-all text-[11.5px] text-ui-strong">
              {b.method === "usdt_trc20" ? `USDT TRC20 · ${b.address}` : `${b.holder} · ${b.bank} · ${b.iban}${b.swift ? ` · ${b.swift}` : ""}${b.country ? ` · ${b.country}` : ""}`}
            </p>
          ) : (
            <p className="text-[11px] text-ui-subtle">Non renseigné.</p>
          )}
          {canFinance && p.beneficiary_status === "pending" && (
            <div className="mt-2 flex gap-2">
              <PrimaryButton onClick={() => verify(true)}>Vérifier</PrimaryButton>
              <DangerButton onClick={() => verify(false)}>Refuser</DangerButton>
            </div>
          )}
        </div>

        <div>
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Relevés mensuels</p>
          <Table head={["Mois", "Qualifiés", "Niveau", "Brut", "Part Master", "Part Sub-IB", "Net", "Statut", ""]} min={720}>
            {data.months.length === 0 && <Empty cols={9} text="Aucun relevé." />}
            {data.months.map((row) => (
              <tr key={row.month} className="border-b border-ui-line/60">
                <td className={`${td} capitalize`}>{fmtMonth(row.month)}</td>
                <td className={`${td} tnum`}>{row.qualified}</td>
                <td className={td}>{row.level ?? "—"}</td>
                <td className={`${td} tnum`}>{usd(row.gross)}</td>
                <td className={`${td} tnum`}>{row.master_share ? `−${usd(row.master_share)}` : "—"}</td>
                <td className={`${td} tnum`}>{row.override ? `+${usd(row.override)}` : "—"}</td>
                <td className={`${td} tnum font-semibold`}>{usd(row.statement?.validated_amount ?? row.net)}</td>
                <td className={td}>
                  <Badge tone={row.status === "validated" ? "up" : row.status === "closed" ? "warn" : "info"}>{MONTH_STATUS[row.status]}</Badge>
                </td>
                <td className={td}>
                  {canFinance && row.status === "closed" && (
                    <GhostButton className="px-2 py-1" onClick={() => validate(row.month)}>
                      Valider
                    </GhostButton>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        </div>

        {canFinance && (
          <form onSubmit={requestAdj} className="border border-ui-line p-3">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Ajustement audité (approbation par une autre personne)</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <TextField label="Montant (USD, négatif = reprise)" type="number" step="0.01" value={adj.amount} onChange={(event) => setAdj({ ...adj, amount: event.target.value })} required />
              <SelectField label="Compartiment" value={adj.bucket} onChange={(event) => setAdj({ ...adj, bucket: event.target.value })}>
                <option value="available">Disponible</option>
                <option value="pending">En validation</option>
              </SelectField>
              <TextField label="Référence" value={adj.reference} onChange={(event) => setAdj({ ...adj, reference: event.target.value })} maxLength={80} required placeholder="ADJ-2026-001" />
              <div className="sm:col-span-2">
                <TextField label="Motif" value={adj.reason} onChange={(event) => setAdj({ ...adj, reason: event.target.value })} maxLength={300} required />
              </div>
              <TextField label="E-mail du client concerné (facultatif)" value={adj.clientEmail} onChange={(event) => setAdj({ ...adj, clientEmail: event.target.value })} maxLength={160} hint="Une reprise liée à un client annule sa qualification." />
            </div>
            <PrimaryButton type="submit" className="mt-3">
              Soumettre l'ajustement
            </PrimaryButton>
          </form>
        )}

        <div>
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Grand livre</p>
          <Table head={["Date", "Écriture", "Compartiment", "Montant", "Réf.", "Par"]}>
            {data.ledger.length === 0 && <Empty cols={6} text="Aucune écriture." />}
            {data.ledger.map((row) => (
              <tr key={row.id} className="border-b border-ui-line/60">
                <td className={`${td} text-ui-muted`}>{fmtDate(row.created_at)}</td>
                <td className={td}>{row.kind}</td>
                <td className={td}>{row.bucket}</td>
                <td className={`${td} tnum font-semibold ${row.amount >= 0 ? "text-[#10B981]" : "text-[#EF4444]"}`}>{usd(row.amount)}</td>
                <td className={`${td} tnum text-ui-muted`}>{row.ref ?? "—"}</td>
                <td className={`${td} text-ui-muted`}>{row.actor_email ?? "—"}</td>
              </tr>
            ))}
          </Table>
        </div>
        <div>
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Journal du partenaire</p>
          <div className="max-h-[260px] overflow-y-auto">
            {data.events.map((row) => (
              <p key={row.id} className="border-b border-ui-line/50 py-1.5 text-[10.5px] text-ui-muted">
                <span className="text-ui-subtle">{fmtDate(row.created_at)}</span> · <span className="text-ui-strong">{row.kind}</span> · {row.actor_email ?? "système"}
              </p>
            ))}
          </div>
        </div>
      </div>
    </Panel>
  );
}

// ── scale & rules ───────────────────────────────────────────────────────────────────────────────────────
function ConfigTab({ data, reload }) {
  const isSuper = data.staffRole === "super_admin";
  const [form, setForm] = useState(() => ({ ...data.config, note: "" }));
  const setLevel = (index, key, value) => setForm((current) => ({ ...current, levels: current.levels.map((level, i) => (i === index ? { ...level, [key]: value } : level)) }));
  const setQ = (key, value) => setForm((current) => ({ ...current, qualification: { ...current.qualification, [key]: value } }));
  const propose = async () => {
    const payload = {
      levels: form.levels.map((level) => ({ key: level.key, name: level.name, min: Number(level.min), rate: Number(level.rate) })),
      qualification: {
        min_deposit: Number(form.qualification.min_deposit),
        min_trade_lots: Number(form.qualification.min_trade_lots),
        count_bot_trades: Boolean(form.qualification.count_bot_trades),
        window_days: Number(form.qualification.window_days),
        max_signups_per_ip: Number(form.qualification.max_signups_per_ip),
      },
      min_withdrawal: Number(form.min_withdrawal),
      validation_days: Number(form.validation_days),
      auto_approve_partners: Boolean(form.auto_approve_partners),
      note: form.note,
    };
    if (await run(() => adminProposeConfig({ data: payload }), "Nouvelle grille soumise à approbation")) reload();
  };
  const decide = async (id, approve) => {
    const note = approve ? "" : ask("Motif du refus :");
    if (note === null) return;
    if (await run(() => adminDecideConfig({ data: { id, approve, note } }), approve ? "Grille activée" : "Proposition refusée")) reload();
  };
  return (
    <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
      <Panel title="Grille CPA et règles de qualification" subtitle={`Version active : ${data.config.version || "par défaut"}. Une modification est activée seulement après approbation par un second super administrateur.`}>
        <Table head={["Clé", "Niveau", "Seuil (qualifiés / mois)", "CPA par trader ($)"]} min={520}>
          {form.levels.map((level, index) => (
            <tr key={index} className="border-b border-ui-line/60">
              <td className={td}>
                <input className="w-[90px] border border-ui-line bg-ui-inset px-2 py-1 text-[11px]" value={level.key} onChange={(event) => setLevel(index, "key", event.target.value)} disabled={!isSuper} />
              </td>
              <td className={td}>
                <input className="w-[130px] border border-ui-line bg-ui-inset px-2 py-1 text-[11px]" value={level.name} onChange={(event) => setLevel(index, "name", event.target.value)} disabled={!isSuper} />
              </td>
              <td className={td}>
                <input type="number" min={1} className="tnum w-[90px] border border-ui-line bg-ui-inset px-2 py-1 text-[11px]" value={level.min} onChange={(event) => setLevel(index, "min", event.target.value)} disabled={!isSuper} />
              </td>
              <td className={td}>
                <input type="number" min={0} step="0.5" className="tnum w-[90px] border border-ui-line bg-ui-inset px-2 py-1 text-[11px]" value={level.rate} onChange={(event) => setLevel(index, "rate", event.target.value)} disabled={!isSuper} />
              </td>
            </tr>
          ))}
        </Table>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <TextField label="Dépôt réel minimum ($)" type="number" min={0} value={form.qualification.min_deposit} onChange={(event) => setQ("min_deposit", event.target.value)} disabled={!isSuper} />
          <TextField label="Volume minimum du trade (lots)" type="number" min={0.01} step="0.01" value={form.qualification.min_trade_lots} onChange={(event) => setQ("min_trade_lots", event.target.value)} disabled={!isSuper} />
          <TextField label="Délai de qualification (jours, 0 = illimité)" type="number" min={0} value={form.qualification.window_days} onChange={(event) => setQ("window_days", event.target.value)} disabled={!isSuper} />
          <TextField label="Inscriptions max. par IP / 24 h" type="number" min={1} value={form.qualification.max_signups_per_ip} onChange={(event) => setQ("max_signups_per_ip", event.target.value)} disabled={!isSuper} />
          <TextField label="Retrait minimum ($)" type="number" min={0} value={form.min_withdrawal} onChange={(event) => setForm({ ...form, min_withdrawal: event.target.value })} disabled={!isSuper} />
          <TextField label="Jours de rapprochement après clôture" type="number" min={0} value={form.validation_days} onChange={(event) => setForm({ ...form, validation_days: event.target.value })} disabled={!isSuper} />
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-[11.5px] text-ui-muted">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.qualification.count_bot_trades} onChange={(event) => setQ("count_bot_trades", event.target.checked)} disabled={!isSuper} /> Les trades de bots comptent comme premier trade
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.auto_approve_partners} onChange={(event) => setForm({ ...form, auto_approve_partners: event.target.checked })} disabled={!isSuper} /> Activer les candidatures automatiquement
          </label>
        </div>
        {isSuper ? (
          <div className="mt-4 flex flex-wrap items-end gap-2">
            <div className="min-w-[260px] flex-1">
              <TextField label="Justification (obligatoire)" value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} maxLength={300} />
            </div>
            <PrimaryButton onClick={propose} disabled={form.note.trim().length < 3}>
              Soumettre à approbation
            </PrimaryButton>
          </div>
        ) : (
          <p className="mt-3 text-[10.5px] text-ui-subtle">Seuls les super administrateurs peuvent proposer une nouvelle grille.</p>
        )}
      </Panel>
      <Panel title="Versions">
        <div className="space-y-2">
          {data.configs.length === 0 && <p className="text-[11px] text-ui-subtle">Grille par défaut en vigueur (aucune version enregistrée).</p>}
          {data.configs.map((row) => (
            <div key={row.id} className="border border-ui-line p-2.5 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-ui-strong">{`Version ${row.id}`}</span>
                <Badge tone={{ active: "up", pending: "warn", rejected: "down", superseded: "neutral" }[row.status]}>{{ active: "Active", pending: "À approuver", rejected: "Refusée", superseded: "Remplacée" }[row.status]}</Badge>
              </div>
              <p className="mt-1 text-ui-muted">
                {row.config.levels.map((level) => `${level.name} ${level.min}+ → $${level.rate}`).join(" · ")}
              </p>
              <p className="mt-1 text-ui-subtle">
                {row.proposed_email} · {fmtDate(row.created_at)} {row.note ? `· ${row.note}` : ""}
              </p>
              {row.decided_email && <p className="text-ui-subtle">{`Décision : ${row.decided_email} · ${fmtDate(row.decided_at)}`}</p>}
              {isSuper && row.status === "pending" && row.proposed_by !== data.userId && (
                <div className="mt-2 flex gap-2">
                  <PrimaryButton className="px-3 py-1" onClick={() => decide(row.id, true)}>
                    Approuver et activer
                  </PrimaryButton>
                  <DangerButton className="px-3 py-1" onClick={() => decide(row.id, false)}>
                    Refuser
                  </DangerButton>
                </div>
              )}
              {row.status === "pending" && row.proposed_by === data.userId && <p className="mt-1 text-[10.5px] text-[#F59E0B]">En attente d'un second super administrateur.</p>}
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

// ── page ────────────────────────────────────────────────────────────────────────────────────────────────
function PartnersAdmin() {
  const [data, setData] = useState(null);
  const [queues, setQueues] = useState(null);
  const [journal, setJournal] = useState(null);
  const [tab, setTab] = useState("partners");
  const [refStatus, setRefStatus] = useState("review");
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [overview, lists] = await Promise.all([adminPartnersOverview(), adminPartnerQueues({ data: { status: refStatus } })]);
      setData(overview);
      setQueues(lists);
      setError("");
    } catch (err) {
      setError(err?.message || "Chargement impossible");
    }
  }, [refStatus]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (tab === "journal") adminPartnerJournal().then(setJournal).catch(() => setJournal([]));
  }, [tab]);

  if (!data || !queues) {
    return (
      <div>
        <PageHeader eyebrow="Back-office" title="Partenaires CPA" />
        {error ? <p className="text-[12px] text-[#EF4444]">{error}</p> : <Loader2 className="h-4 w-4 animate-spin text-ui-subtle" />}
      </div>
    );
  }
  const role = data.staffRole;
  const canFinance = ["admin", "super_admin", "finance"].includes(role);
  const canCompliance = ["admin", "super_admin", "compliance"].includes(role);
  const c = data.counts;
  const TABS = [
    { id: "partners", label: "Partenaires", badge: c.applications },
    { id: "review", label: "Qualifications", badge: c.reviews },
    { id: "withdrawals", label: "Retraits", badge: c.withdrawals },
    { id: "adjustments", label: "Ajustements", badge: c.adjustments },
    { id: "months", label: "Clôtures", badge: c.to_validate },
    { id: "config", label: "Grille & règles" },
    { id: "journal", label: "Journal" },
  ];
  const lastMonth = (() => {
    const d = new Date(`${data.month}T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - 1);
    return monthOf(d);
  })();
  const filtered = data.partners.filter((row) => !search || `${row.code} ${row.email} ${row.full_name ?? ""}`.toLowerCase().includes(search.toLowerCase()));

  const review = async (clientId, decision) => {
    const note = decision === "reevaluate" ? "" : ask(decision === "clear" ? "Motif de la levée des alertes :" : "Motif du refus :");
    if (note === null) return;
    if (await run(() => adminReviewReferral({ data: { clientId, decision, ...(note ? { note } : {}) } }), "Décision enregistrée")) load();
  };
  const move = async (id, status) => {
    let reference = "";
    let note = "";
    if (status === "paid") {
      reference = ask("Référence du paiement (hash de transaction ou référence bancaire) :");
      if (!reference) return;
    }
    if (status === "rejected") {
      note = ask("Motif du refus (communiqué au partenaire) :");
      if (!note) return;
    }
    if (await run(() => adminMoveWithdrawal({ data: { id, status, ...(reference ? { reference } : {}), ...(note ? { note } : {}) } }), "Retrait mis à jour")) load();
  };
  const decideAdj = async (id, approve) => {
    const note = ask(approve ? "Commentaire (facultatif) :" : "Motif du refus :");
    if (note === null) return;
    if (await run(() => adminDecideAdjustment({ data: { id, approve, note } }), approve ? "Ajustement approuvé" : "Ajustement refusé")) load();
  };
  const close = async (month) => {
    if (!window.confirm(t("Clôturer ce mois ? Les commissions passeront en validation."))) return;
    const result = await run(() => adminCloseMonth({ data: { month } }));
    if (result) {
      toast.success(`${t("Mois clôturé")} · ${result.closed}`);
      load();
    }
  };
  const exportReport = async () => {
    const to = data.month;
    const d = new Date(`${to}T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - 11);
    const rows = await run(() => adminCommissionReport({ data: { from: monthOf(d), to } }));
    if (!rows) return;
    downloadCsv(`commissions-cpa-${to.slice(0, 7)}.csv`, rows, [
      { label: "Mois", value: "month" },
      { label: "Code", value: "code" },
      { label: "E-mail", value: "email" },
      { label: "Type", value: "kind" },
      { label: "Master IB", value: "master" },
      { label: "Qualifiés", value: "qualified" },
      { label: "Niveau", value: "level" },
      { label: "CPA", value: "rate" },
      { label: "Brut", value: "gross" },
      { label: "Part Master", value: "master_share" },
      { label: "Part Sub-IB", value: "override" },
      { label: "Net", value: "net" },
      { label: "Statut", value: "status" },
      { label: "Montant validé", value: "validated_amount" },
    ]);
  };

  return (
    <div>
      <PageHeader
        eyebrow="Back-office"
        title="Partenaires CPA"
        subtitle="IB, affiliés, Master IB et Sub-IB : qualifications, niveaux mensuels, clôtures, retraits et ajustements audités."
        actions={
          <>
            <GhostButton onClick={load}>
              <RefreshCw className="mr-1 inline h-3.5 w-3.5" />
              Actualiser
            </GhostButton>
            <GhostButton onClick={exportReport}>
              <Download className="mr-1 inline h-3.5 w-3.5" />
              Export CSV (12 mois)
            </GhostButton>
          </>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Partenaires actifs" value={data.partners.filter((row) => row.status === "active").length} hint={`${c.applications} candidature(s) en attente`} />
        <StatCard label="Qualifiés ce mois" value={c.qualified_month} tone="up" />
        <StatCard label="Commissions estimées (mois)" value={usd(data.partners.reduce((sum, row) => sum + row.estimated, 0))} />
        <StatCard label="Disponible aux partenaires" value={usd(data.partners.reduce((sum, row) => sum + row.available, 0))} hint={`${c.beneficiaries} compte(s) bénéficiaire(s) à vérifier`} />
      </div>

      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-ui-line [scrollbar-width:none]">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3 py-2 text-[11px] font-semibold ${tab === item.id ? "border-b-2 border-[#C8A96A] text-ui-strong" : "text-ui-subtle hover:text-ui-strong"}`}
          >
            {item.label}
            {item.badge > 0 && <span className="bg-[#C8A96A]/20 px-1.5 text-[9.5px] text-[#C8A96A]">{item.badge}</span>}
          </button>
        ))}
      </div>

      {tab === "partners" && (
        <div className={`grid gap-4 ${selected ? "2xl:grid-cols-[1fr_1fr]" : ""}`}>
          <Panel title="Partenaires" actions={<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("Rechercher (code, e-mail)")} className="w-[200px] border border-ui-line bg-ui-inset px-2 py-1 text-[11px]" />}>
            <Table head={["Code", "Partenaire", "Statut", "Master", "Clients", "Qualifiés (mois)", "Niveau", "Estimée", "Disponible", "Payée"]} min={900}>
              {filtered.length === 0 && <Empty cols={10} text="Aucun partenaire." />}
              {filtered.map((row) => (
                <tr key={row.id} onClick={() => setSelected(row.id)} className={`cursor-pointer border-b border-ui-line/60 hover:bg-ui-raised ${selected === row.id ? "bg-ui-raised" : ""}`}>
                  <td className={`${td} tnum font-semibold text-ui-strong`}>{row.code}</td>
                  <td className={td}>
                    <p className="text-ui-strong">{row.full_name ?? "—"}</p>
                    <p className="text-[10px] text-ui-subtle">{row.email}</p>
                  </td>
                  <td className={td}>
                    <Badge tone={STATUS_TONE[row.status]}>{PARTNER_STATUS[row.status]}</Badge>
                    {!row.eligible && <Badge tone="down" className="ml-1">Suspendu CPA</Badge>}
                  </td>
                  <td className={`${td} text-ui-muted`}>{row.can_recruit ? "Master IB" : row.parent_code ?? "—"}</td>
                  <td className={`${td} tnum`}>{row.referrals}</td>
                  <td className={`${td} tnum`}>{row.qualified}</td>
                  <td className={td}>{row.level ?? "—"}</td>
                  <td className={`${td} tnum`}>{usd(row.estimated)}</td>
                  <td className={`${td} tnum`}>{usd(row.available)}</td>
                  <td className={`${td} tnum`}>{usd(row.paid)}</td>
                </tr>
              ))}
            </Table>
          </Panel>
          {selected && <PartnerFile key={selected} id={selected} staffRole={role} onClose={() => setSelected(null)} onChanged={load} />}
        </div>
      )}

      {tab === "review" && (
        <Panel
          title="Qualifications des clients parrainés"
          subtitle="Les alertes de fraude ou de doublon bloquent la commission jusqu'à décision de la conformité."
          actions={
            <select value={refStatus} onChange={(event) => setRefStatus(event.target.value)} className="border border-ui-line bg-ui-inset px-2 py-1 text-[11px]">
              {["review", "attributed", "qualified", "rejected", "reversed", "all"].map((status) => (
                <option key={status} value={status}>
                  {status === "all" ? t("Tous") : t(REFERRAL_STATUS[status])}
                </option>
              ))}
            </select>
          }
        >
          <Table head={["Client", "Partenaire", "Inscription", "KYC · Dépôt · Trade", "Alertes", "Statut", ""]} min={900}>
            {queues.referrals.length === 0 && <Empty cols={7} />}
            {queues.referrals.map((row) => (
              <tr key={row.client_id} className="border-b border-ui-line/60">
                <td className={td}>
                  <p className="text-ui-strong">{row.client_name ?? "—"}</p>
                  <p className="text-[10px] text-ui-subtle">{row.client_email}</p>
                </td>
                <td className={`${td} tnum`}>{row.partner_code}</td>
                <td className={`${td} text-ui-muted`}>
                  {fmtDate(row.created_at)}
                  <p className="text-[10px] text-ui-subtle">
                    {row.source === "code" ? t("code saisi") : t("lien")} · IP {row.signup_ip ?? "—"}
                  </p>
                </td>
                <td className={`${td} text-ui-muted`}>
                  {["kyc", "deposit", "trade"].map((key) => (row.checks?.[key] ? "✓" : "·")).join("  ")}
                  {row.checks?.deposit_ref && <p className="tnum text-[10px] text-ui-subtle">{row.checks.deposit_ref}</p>}
                </td>
                <td className={td}>
                  {(row.flags ?? []).map((flag) => (
                    <Badge key={flag} tone="warn" className="mb-1 mr-1">
                      {FLAG_LABELS[flag] ?? flag}
                    </Badge>
                  ))}
                  {row.review_note && <p className="text-[10px] text-ui-subtle">{row.review_note}</p>}
                </td>
                <td className={td}>
                  <Badge tone={REF_TONE[row.status]}>{REFERRAL_STATUS[row.status]}</Badge>
                  {row.qualification_id && <p className="tnum mt-1 text-[10px] text-ui-subtle">{row.qualification_id}</p>}
                </td>
                <td className={td}>
                  {canCompliance && row.status === "review" && (
                    <div className="flex flex-col gap-1">
                      <PrimaryButton className="px-2 py-1" onClick={() => review(row.client_id, "clear")}>
                        Lever les alertes
                      </PrimaryButton>
                      <DangerButton className="px-2 py-1" onClick={() => review(row.client_id, "reject")}>
                        Refuser
                      </DangerButton>
                    </div>
                  )}
                  {canCompliance && row.status === "attributed" && (
                    <GhostButton className="px-2 py-1" onClick={() => review(row.client_id, "reevaluate")}>
                      Réévaluer
                    </GhostButton>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        </Panel>
      )}

      {tab === "withdrawals" && (
        <Panel title="Retraits de commissions" subtitle="Payés uniquement vers le compte bénéficiaire vérifié enregistré au moment de la demande.">
          <Table head={["Date", "Partenaire", "Montant", "Bénéficiaire", "Statut", "Référence", ""]} min={900}>
            {queues.withdrawals.length === 0 && <Empty cols={7} />}
            {queues.withdrawals.map((row) => {
              const b = row.beneficiary ?? {};
              return (
                <tr key={row.id} className="border-b border-ui-line/60">
                  <td className={`${td} text-ui-muted`}>{fmtDate(row.created_at)}</td>
                  <td className={td}>
                    <p className="tnum text-ui-strong">{row.partner_code}</p>
                    <p className="text-[10px] text-ui-subtle">{row.partner_email}</p>
                  </td>
                  <td className={`${td} tnum font-semibold`}>{usd(row.amount)}</td>
                  <td className={`${td} tnum max-w-[220px] break-all text-[10.5px] text-ui-muted`}>{b.method === "usdt_trc20" ? `USDT TRC20 · ${b.address}` : `${b.holder ?? ""} · ${b.bank ?? ""} · ${b.iban ?? ""}`}</td>
                  <td className={td}>
                    <Badge tone={WD_TONE[row.status]}>{WITHDRAWAL_STATUS[row.status]}</Badge>
                    {row.decided_by && <p className="mt-1 text-[10px] text-ui-subtle">{row.decided_by}</p>}
                  </td>
                  <td className={`${td} tnum text-ui-muted`}>{row.reference || row.note || "—"}</td>
                  <td className={td}>
                    {canFinance && !["paid", "rejected"].includes(row.status) && (
                      <div className="flex flex-wrap gap-1">
                        {row.status === "pending" && (
                          <GhostButton className="px-2 py-1" onClick={() => move(row.id, "under_review")}>
                            En revue
                          </GhostButton>
                        )}
                        {["pending", "under_review"].includes(row.status) && (
                          <PrimaryButton className="px-2 py-1" onClick={() => move(row.id, "approved")}>
                            Approuver
                          </PrimaryButton>
                        )}
                        {row.status === "approved" && (
                          <GhostButton className="px-2 py-1" onClick={() => move(row.id, "processing")}>
                            En paiement
                          </GhostButton>
                        )}
                        {["approved", "processing"].includes(row.status) && (
                          <PrimaryButton className="px-2 py-1" onClick={() => move(row.id, "paid")}>
                            Marquer payé
                          </PrimaryButton>
                        )}
                        <DangerButton className="px-2 py-1" onClick={() => move(row.id, "rejected")}>
                          Refuser
                        </DangerButton>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </Table>
        </Panel>
      )}

      {tab === "adjustments" && (
        <Panel title="Ajustements de commissions" subtitle="Créés depuis le dossier d'un partenaire ; écrits au grand livre seulement après approbation par une autre personne.">
          <Table head={["Date", "Partenaire", "Montant", "Compartiment", "Motif", "Demandé par", "Statut", ""]} min={900}>
            {queues.adjustments.length === 0 && <Empty cols={8} />}
            {queues.adjustments.map((row) => (
              <tr key={row.id} className="border-b border-ui-line/60">
                <td className={`${td} text-ui-muted`}>{fmtDate(row.created_at)}</td>
                <td className={`${td} tnum`}>{row.partner_code}</td>
                <td className={`${td} tnum font-semibold ${row.amount >= 0 ? "text-[#10B981]" : "text-[#EF4444]"}`}>{usd(row.amount)}</td>
                <td className={td}>{row.bucket === "available" ? t("Disponible") : t("En validation")}</td>
                <td className={td}>
                  {row.reason}
                  <p className="tnum text-[10px] text-ui-subtle">{row.reference}</p>
                </td>
                <td className={`${td} text-ui-muted`}>{row.requested_email}</td>
                <td className={td}>
                  <Badge tone={{ pending: "warn", approved: "up", rejected: "down" }[row.status]}>{{ pending: "À approuver", approved: "Approuvé", rejected: "Refusé" }[row.status]}</Badge>
                  {row.decided_email && <p className="mt-1 text-[10px] text-ui-subtle">{row.decided_email}</p>}
                </td>
                <td className={td}>
                  {canFinance && row.status === "pending" && row.requested_by !== data.userId && (
                    <div className="flex gap-1">
                      <PrimaryButton className="px-2 py-1" onClick={() => decideAdj(row.id, true)}>
                        Approuver
                      </PrimaryButton>
                      <DangerButton className="px-2 py-1" onClick={() => decideAdj(row.id, false)}>
                        Refuser
                      </DangerButton>
                    </div>
                  )}
                  {row.status === "pending" && row.requested_by === data.userId && <span className="text-[10px] text-ui-subtle">Approbation par un autre membre</span>}
                </td>
              </tr>
            ))}
          </Table>
        </Panel>
      )}

      {tab === "months" && (
        <Panel
          title="Clôtures mensuelles"
          subtitle="Le 1er de chaque mois (UTC), le mois précédent est figé, rapproché et passé en validation automatiquement. Les relevés deviennent disponibles après la période de rapprochement."
          actions={
            canFinance && (
              <PrimaryButton onClick={() => close(lastMonth)} className="px-3 py-1.5">
                {`${t("Clôturer")} ${fmtMonth(lastMonth)}`}
              </PrimaryButton>
            )
          }
        >
          <Table head={["Mois", "Statut", "Partenaires", "Traders qualifiés", "Commissions nettes"]} min={560}>
            {data.months.length === 0 && <Empty cols={5} text="Aucun mois enregistré." />}
            {data.months.map((row) => (
              <tr key={`${row.month}-${row.status}`} className="border-b border-ui-line/60">
                <td className={`${td} capitalize`}>{fmtMonth(row.month)}</td>
                <td className={td}>
                  <Badge tone={row.status === "validated" ? "up" : row.status === "closed" ? "warn" : "info"}>{MONTH_STATUS[row.status]}</Badge>
                </td>
                <td className={`${td} tnum`}>{row.partners}</td>
                <td className={`${td} tnum`}>{row.qualified}</td>
                <td className={`${td} tnum font-semibold`}>{usd(row.net)}</td>
              </tr>
            ))}
          </Table>
          <p className="mt-3 text-[10.5px] text-ui-subtle">{`La validation partenaire par partenaire se fait depuis son dossier (onglet Partenaires) ou automatiquement après ${data.config.validation_days} jour(s).`}</p>
        </Panel>
      )}

      {tab === "config" && <ConfigTab key={data.configs.map((row) => `${row.id}${row.status}`).join()} data={data} reload={load} />}

      {tab === "journal" && (
        <Panel title="Journal d'audit des commissions" subtitle="Ajout seul : aucune écriture ne peut être modifiée ni supprimée.">
          {!journal ? (
            <Loader2 className="h-4 w-4 animate-spin text-ui-subtle" />
          ) : (
            <Table head={["Date", "Événement", "Partenaire", "Par", "Détail"]} min={760}>
              {journal.length === 0 && <Empty cols={5} text="Journal vide." />}
              {journal.map((row) => (
                <tr key={row.id} className="border-b border-ui-line/60">
                  <td className={`${td} text-ui-muted`}>{fmtDate(row.created_at)}</td>
                  <td className={`${td} text-ui-strong`}>{row.kind}</td>
                  <td className={`${td} tnum`}>{row.partner_code ?? "—"}</td>
                  <td className={`${td} text-ui-muted`}>{row.actor_email ?? "système"}</td>
                  <td className={`${td} tnum max-w-[360px] truncate text-[10.5px] text-ui-subtle`} title={JSON.stringify(row.data)}>
                    {JSON.stringify(row.data)}
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </Panel>
      )}
    </div>
  );
}
