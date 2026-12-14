import { t, uiLocale } from "@/i18n/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, Copy, Crown, FileUp, Loader2, Minus, ShieldCheck, Trophy, Users } from "lucide-react";
import { toast } from "@/lib/toast";
import { formatMoney } from "@/lib/instruments";
import { BENEFICIARY_METHODS, DOC_STATUS, KYB_DOCUMENTS, PARTNER_STATUS, REFERRAL_STATUS, WITHDRAWAL_STATUS } from "@/lib/partners";
import { applyPartner, checkMasterCode, getPartnerPortal, requestPartnerWithdrawal, savePartnerBeneficiary, uploadPartnerDocument } from "@/lib/partners-fns";
import { db } from "@/api/client";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatCard from "@/components/app/StatCard";
import { Badge, GhostButton, PrimaryButton, SelectField, TextAreaField, TextField } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/partenaire")({
  head: () => ({ meta: [{ title: t("Programme partenaire · Fintex Capital") }] }),
  validateSearch: (search) => ({ master: typeof search.master === "string" ? search.master.slice(0, 16) : undefined }),
  component: PartnerPage,
});

const usd = (value) => `${Number(value) < 0 ? "−" : ""}$${formatMoney(Math.abs(Number(value) || 0))}`;
const fmtDate = (value) => (value ? new Date(value).toLocaleDateString(uiLocale(), { day: "2-digit", month: "short", year: "numeric" }) : "—");
const fmtMonth = (value) => (value ? new Date(`${value}T00:00:00Z`).toLocaleDateString(uiLocale(), { month: "long", year: "numeric", timeZone: "UTC" }) : "—");
const REF_TONE = { attributed: "info", review: "warn", qualified: "up", rejected: "down", reversed: "down" };
const WD_TONE = { pending: "info", under_review: "warn", approved: "info", processing: "warn", paid: "up", rejected: "down" };
const MONTH_STATUS = { open: "En cours", closed: "En validation", validated: "Validé" };

function CopyField({ label, value }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    } catch {
      toast.error(t("Copie impossible : sélectionnez le lien manuellement."));
    }
  };
  return (
    <div>
      <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">{label}</p>
      <div className="mt-1 flex items-stretch">
        <input readOnly value={value} onFocus={(event) => event.target.select()} className="tnum min-w-0 flex-1 border border-ui-line bg-ui-inset px-2.5 py-2 text-[11.5px] text-ui-strong" />
        <button type="button" onClick={copy} className="flex items-center gap-1 border border-l-0 border-ui-line px-3 text-[10.5px] font-semibold text-ui-muted hover:text-ui-strong">
          {done ? <Check className="h-3.5 w-3.5 text-[#10B981]" /> : <Copy className="h-3.5 w-3.5" />}
          {done ? "Copié" : "Copier"}
        </button>
      </div>
    </div>
  );
}

function LevelScale({ levels, current }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[420px] text-[11.5px]">
        <thead>
          <tr className="border-b border-ui-line text-left text-[9.5px] uppercase tracking-[0.12em] text-ui-subtle">
            <th className="py-2 pr-3 font-semibold">Niveau</th>
            <th className="py-2 pr-3 font-semibold">Traders qualifiés / mois</th>
            <th className="py-2 text-right font-semibold">Commission par trader</th>
          </tr>
        </thead>
        <tbody>
          {levels.map((level, index) => {
            const upper = levels[index + 1] ? `${level.min}–${levels[index + 1].min - 1}` : `${level.min}+`;
            const active = current === level.key;
            return (
              <tr key={level.key} className={`border-b border-ui-line/60 ${active ? "bg-[#10B981]/10" : ""}`}>
                <td className="py-2 pr-3 font-semibold text-ui-strong">
                  {level.name} {active && <Badge tone="up">Votre niveau</Badge>}
                </td>
                <td className="tnum py-2 pr-3 text-ui-muted">{upper}</td>
                <td className="tnum py-2 text-right font-semibold text-ui-strong">{usd(level.rate)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Application({ program, master: initialMaster, onDone }) {
  const [form, setForm] = useState({
    kind: "ib",
    entity_type: "individual",
    company: "",
    registration_number: "",
    incorporation_country: "",
    registered_address: "",
    beneficial_owners: "",
    website: "",
    channels: "",
    audience: "",
    country: "",
    master_code: initialMaster ?? "",
    pep: "no",
    sanctions_confirmed: false,
    marketing_confirmed: false,
    accept_terms: false,
  });
  const [masterOk, setMasterOk] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.type === "checkbox" ? event.target.checked : event.target.value }));

  useEffect(() => {
    const code = form.master_code.trim();
    if (code.length < 5) {
      setMasterOk(null);
      return;
    }
    let live = true;
    checkMasterCode({ data: { code } })
      .then((result) => live && setMasterOk(result.valid))
      .catch(() => live && setMasterOk(false));
    return () => {
      live = false;
    };
  }, [form.master_code]);

  const submit = async (event) => {
    event.preventDefault();
    if (!form.accept_terms || !form.sanctions_confirmed || !form.marketing_confirmed) {
      toast.error(t("Confirmez les déclarations et acceptez les conditions du programme partenaire."));
      return;
    }
    setBusy(true);
    try {
      const { accept_terms: _accepted, sanctions_confirmed: _s, marketing_confirmed: _m, master_code, ...rest } = form;
      const company = ["company", "registration_number", "incorporation_country", "registered_address", "beneficial_owners"];
      const clean = Object.fromEntries(Object.entries(rest).filter(([key, value]) => value !== "" && (form.entity_type === "company" || !company.includes(key))));
      await applyPartner({ data: { ...clean, ...(master_code && masterOk ? { master_code } : {}), sanctions_confirmed: true, marketing_confirmed: true, accept_terms: true } });
      toast.success(t("Candidature envoyée"));
      onDone();
    } catch (error) {
      toast.error(error?.message || t("Envoi impossible"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[1.1fr_1fr]">
      <Panel title="Devenir partenaire" subtitle="IB ou affilié : rémunéré pour chaque trader qualifié que vous présentez.">
        <form onSubmit={submit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField label="Type de partenariat" value={form.kind} onChange={set("kind")}>
              <option value="ib">Introducing Broker (IB)</option>
              <option value="affiliate">Affilié</option>
            </SelectField>
            <SelectField label="Vous postulez en tant que" value={form.entity_type} onChange={set("entity_type")}>
              <option value="individual">Particulier</option>
              <option value="company">Société</option>
            </SelectField>
            <TextField label="Site web ou réseau principal" value={form.website} onChange={set("website")} maxLength={200} placeholder="https://" />
            <TextField label="Pays d'activité" value={form.country} onChange={set("country")} maxLength={60} placeholder="Émirats arabes unis" />
          </div>
          {form.entity_type === "company" && (
            <div className="space-y-3 border border-ui-line p-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Société (KYB)</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField label="Raison sociale" value={form.company} onChange={set("company")} maxLength={120} required />
                <TextField label="Numéro d'immatriculation" value={form.registration_number} onChange={set("registration_number")} maxLength={60} required />
                <TextField label="Pays d'immatriculation" value={form.incorporation_country} onChange={set("incorporation_country")} maxLength={60} placeholder="Chypre" required />
                <TextField label="Adresse du siège" value={form.registered_address} onChange={set("registered_address")} maxLength={240} placeholder="Limassol, Chypre" required />
              </div>
              <TextAreaField label="Bénéficiaires effectifs (25 % et plus) et administrateurs" value={form.beneficial_owners} onChange={set("beneficial_owners")} maxLength={400} className="min-h-[64px]" placeholder={t("Nom, fonction, pourcentage détenu")} required />
              <p className="text-[10.5px] text-ui-subtle">Après l'envoi, vous déposerez les documents de la société (certificat de constitution, statuts, justificatif d'adresse, pièces des bénéficiaires effectifs).</p>
            </div>
          )}
          <TextAreaField label="Comment présenterez-vous Fintex ?" value={form.channels} onChange={set("channels")} maxLength={400} required placeholder={t("Communauté de traders, formation, réseaux sociaux…")} />
          <TextAreaField label="Votre audience (facultatif)" value={form.audience} onChange={set("audience")} maxLength={400} className="min-h-[64px]" />
          <TextField
            label="Code Master IB (facultatif)"
            value={form.master_code}
            onChange={set("master_code")}
            maxLength={16}
            hint={masterOk === true ? "Vous rejoindrez ce Master IB comme Sub-IB." : masterOk === false ? "Code Master IB inconnu : il sera ignoré." : "Si un Master IB vous a invité."}
          />
          <SelectField label="Personne politiquement exposée (PPE)" value={form.pep} onChange={set("pep")}>
            <option value="no">Non, ni moi ni un proche ni un bénéficiaire effectif</option>
            <option value="yes">Oui (une vérification renforcée sera faite)</option>
          </SelectField>
          <label className="flex items-start gap-2 text-[11px] leading-relaxed text-ui-muted">
            <input type="checkbox" checked={form.sanctions_confirmed} onChange={set("sanctions_confirmed")} className="mt-0.5" />
            <span>Je certifie que ni moi ni la société ni ses bénéficiaires effectifs ne figurons sur une liste de sanctions internationales, et que les informations fournies sont exactes.</span>
          </label>
          <label className="flex items-start gap-2 text-[11px] leading-relaxed text-ui-muted">
            <input type="checkbox" checked={form.marketing_confirmed} onChange={set("marketing_confirmed")} className="mt-0.5" />
            <span>Je m'engage à une promotion loyale : aucune promesse de gain, mention du risque des CFD, pas de spam ni d'usage de la marque Fintex dans des publicités payantes sans accord écrit.</span>
          </label>
          <label className="flex items-start gap-2 text-[11px] leading-relaxed text-ui-muted">
            <input type="checkbox" checked={form.accept_terms} onChange={set("accept_terms")} className="mt-0.5" />
            <span>
              J'accepte les conditions du programme : commission CPA par trader qualifié uniquement (KYC validé, dépôt réel confirmé, premier trade réel), une seule commission par client, pas d'auto-parrainage ni de comptes en double, et contrôles de conformité avant tout paiement.
            </span>
          </label>
          <PrimaryButton type="submit" disabled={busy}>
            {busy ? <Loader2 className="mr-1 inline h-3.5 w-3.5 animate-spin" /> : null}Envoyer ma candidature
          </PrimaryButton>
        </form>
      </Panel>
      <Panel title="Grille CPA mensuelle" subtitle="Tous les traders qualifiés du mois sont payés au niveau atteint.">
        <LevelScale levels={program.levels} />
        <ul className="mt-4 space-y-1.5 text-[11px] leading-relaxed text-ui-muted">
          <li>{`· Un trader qualifié = inscrit via votre lien ou code, KYC validé, dépôt réel confirmé d'au moins ${usd(program.min_deposit)} et un premier trade réel.`}</li>
          <li>· Les comptes démo, internes, en double ou frauduleux ne sont jamais rémunérés.</li>
          <li>{`· Clôture le 1er de chaque mois, puis ${program.validation_days} jour(s) de rapprochement avant que la commission devienne retirable.`}</li>
          <li>{`· Retrait minimum : ${usd(program.min_withdrawal)}, vers un compte bénéficiaire vérifié.`}</li>
        </ul>
      </Panel>
    </div>
  );
}

function Verification({ kyb, onChanged }) {
  const [busy, setBusy] = useState("");
  const upload = async (docType, file) => {
    if (!file) return;
    setBusy(docType);
    try {
      const { file_uri } = await db.files.upload({ file });
      await uploadPartnerDocument({ data: { doc_type: docType, file_uri, file_name: file.name.slice(0, 160) } });
      toast.success(t("Document envoyé"));
      onChanged();
    } catch (error) {
      toast.error(error?.message || t("Envoi impossible"));
    } finally {
      setBusy("");
    }
  };
  const KYC = { approved: ["Validé", "up"], pending: ["En vérification", "warn"], rejected: ["Refusé", "down"] };
  const [kycLabel, kycTone] = KYC[kyb.kycStatus] ?? ["À compléter", "neutral"];
  const TONE = { approved: "up", pending: "warn", rejected: "down" };
  const docs = kyb.entityType === "company" ? KYB_DOCUMENTS : [];
  return (
    <Panel title="Vérification du partenaire" subtitle={kyb.entityType === "company" ? "KYC du demandeur et KYB de la société : l'activation suit la validation de chaque élément." : "Votre KYC doit être validé avant l'activation de votre espace partenaire."}>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 border border-ui-line px-3 py-2.5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#C8A96A]" />
            <span className="text-[12px] font-semibold text-ui-strong">{kyb.entityType === "company" ? "KYC du représentant légal" : "Vérification d'identité (KYC)"}</span>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone={kycTone}>{kycLabel}</Badge>
            {kyb.kycStatus !== "approved" && kyb.kycStatus !== "pending" && (
              <Link to="/verification-kyc" className="text-[11px] font-semibold text-[#C8A96A] underline">
                Compléter mon KYC
              </Link>
            )}
          </div>
        </div>
        {docs.map((doc) => {
          const current = kyb.latest[doc.id];
          return (
            <div key={doc.id} className="flex flex-wrap items-center justify-between gap-2 border border-ui-line px-3 py-2.5">
              <div className="min-w-0">
                <p className="text-[12px] font-semibold text-ui-strong">
                  {t(doc.label)} {!doc.required && <span className="text-[10.5px] font-normal text-ui-subtle">{t("(facultatif)")}</span>}
                </p>
                {current && <p className="truncate text-[10.5px] text-ui-subtle">{current.file_name}</p>}
                {current?.status === "rejected" && current.note && <p className="text-[10.5px] text-[#EF4444]">{current.note}</p>}
              </div>
              <div className="flex items-center gap-2">
                {current && <Badge tone={TONE[current.status]}>{DOC_STATUS[current.status]}</Badge>}
                {current?.status !== "approved" && (
                  <label className={`flex cursor-pointer items-center gap-1 border border-ui-line px-2.5 py-1.5 text-[10.5px] font-semibold text-ui-muted hover:text-ui-strong ${busy ? "pointer-events-none opacity-50" : ""}`}>
                    {busy === doc.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileUp className="h-3.5 w-3.5" />}
                    {current ? t("Remplacer") : t("Envoyer")}
                    <input type="file" accept="image/jpeg,image/png,image/webp,image/heic,application/pdf" className="hidden" onChange={(event) => upload(doc.id, event.target.files?.[0])} />
                  </label>
                )}
              </div>
            </div>
          );
        })}
        <p className="pt-1 text-[10.5px] text-ui-subtle">PDF, JPG, PNG, WEBP ou HEIC, 10 Mo maximum. Documents stockés de façon privée, consultés uniquement par l'équipe conformité.</p>
      </div>
    </Panel>
  );
}

function Beneficiary({ partner, onSaved }) {
  const current = partner.beneficiary ?? {};
  const [form, setForm] = useState({
    method: current.method ?? "usdt_trc20",
    address: current.address ?? "",
    holder: current.holder ?? "",
    bank: current.bank ?? "",
    iban: current.iban ?? "",
    swift: current.swift ?? "",
    country: current.country ?? "",
  });
  const [busy, setBusy] = useState(false);
  const set = (key) => (event) => setForm((value) => ({ ...value, [key]: event.target.value.replace(/\s+/g, key === "iban" || key === "address" ? "" : " ") }));
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const data =
        form.method === "usdt_trc20"
          ? { method: "usdt_trc20", address: form.address.trim() }
          : { method: "bank", holder: form.holder, bank: form.bank, iban: form.iban, ...(form.swift ? { swift: form.swift } : {}), ...(form.country ? { country: form.country } : {}) };
      await savePartnerBeneficiary({ data });
      toast.success(t("Compte bénéficiaire envoyé pour vérification"));
      onSaved();
    } catch (error) {
      toast.error(error?.message || t("Enregistrement impossible"));
    } finally {
      setBusy(false);
    }
  };
  const STATUS = { none: ["Aucun compte", "neutral"], pending: ["En vérification", "warn"], verified: ["Vérifié", "up"], rejected: ["Refusé", "down"] };
  const [statusLabel, tone] = STATUS[partner.beneficiary_status] ?? STATUS.none;
  return (
    <Panel title="Compte bénéficiaire" actions={<Badge tone={tone}>{statusLabel}</Badge>} subtitle="Les commissions sont payées uniquement sur ce compte, après sa vérification par le service financier.">
      <form onSubmit={submit} className="space-y-3">
        <SelectField label="Moyen de paiement" value={form.method} onChange={(event) => setForm((value) => ({ ...value, method: event.target.value }))}>
          {BENEFICIARY_METHODS.map((method) => (
            <option key={method.id} value={method.id}>
              {t(method.label)}
            </option>
          ))}
        </SelectField>
        {form.method === "usdt_trc20" ? (
          <TextField label="Adresse USDT (réseau TRON TRC20)" value={form.address} onChange={set("address")} maxLength={34} placeholder="T…" />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="Titulaire du compte" value={form.holder} onChange={set("holder")} maxLength={120} />
            <TextField label="Banque" value={form.bank} onChange={set("bank")} maxLength={120} />
            <TextField label="IBAN / numéro de compte" value={form.iban} onChange={set("iban")} maxLength={40} />
            <TextField label="SWIFT / BIC" value={form.swift} onChange={set("swift")} maxLength={15} />
            <TextField label="Pays de la banque" value={form.country} onChange={set("country")} maxLength={60} placeholder="Chypre" />
          </div>
        )}
        <p className="text-[10.5px] text-ui-subtle">Toute modification renvoie le compte en vérification. Le titulaire doit être vous-même ou votre société.</p>
        <PrimaryButton type="submit" disabled={busy}>
          Enregistrer
        </PrimaryButton>
      </form>
    </Panel>
  );
}

function Withdraw({ data, onDone }) {
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const { wallet, program, partner } = data;
  const blocked = !partner.eligible
    ? "Vos commissions sont suspendues : contactez le service partenaires."
    : partner.beneficiary_status !== "verified"
      ? "Ajoutez un compte bénéficiaire vérifié pour demander un retrait."
      : !partner.kyc_approved
        ? "Votre vérification d'identité (KYC) doit être validée avant un retrait."
        : wallet.available < program.min_withdrawal
          ? `Solde disponible inférieur au minimum de retrait (${usd(program.min_withdrawal)}).`
          : null;
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await requestPartnerWithdrawal({ data: { amount: Number(amount) } });
      toast.success(t("Demande de retrait envoyée"));
      setAmount("");
      onDone();
    } catch (error) {
      toast.error(error?.message || t("Demande impossible"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel title="Retirer mes commissions" subtitle={`Disponible : ${usd(wallet.available)} · minimum ${usd(program.min_withdrawal)}`}>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
        <div className="w-[180px]">
          <TextField label="Montant (USD)" type="number" min={program.min_withdrawal} max={wallet.available} step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} disabled={Boolean(blocked)} />
        </div>
        <GhostButton type="button" disabled={Boolean(blocked)} onClick={() => setAmount(String(wallet.available))}>
          Tout
        </GhostButton>
        <PrimaryButton type="submit" disabled={Boolean(blocked) || busy || !(Number(amount) > 0)}>
          Demander le retrait
        </PrimaryButton>
      </form>
      {blocked && <p className="mt-2 text-[10.5px] text-[#F59E0B]">{blocked}</p>}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[520px] text-[11.5px]">
          <thead>
            <tr className="border-b border-ui-line text-left text-[9.5px] uppercase tracking-[0.12em] text-ui-subtle">
              <th className="py-2 pr-3 font-semibold">Date</th>
              <th className="py-2 pr-3 font-semibold">Montant</th>
              <th className="py-2 pr-3 font-semibold">Statut</th>
              <th className="py-2 font-semibold">Référence</th>
            </tr>
          </thead>
          <tbody>
            {data.withdrawals.length === 0 && (
              <tr>
                <td colSpan={4} className="py-4 text-center text-ui-subtle">
                  Aucun retrait pour le moment.
                </td>
              </tr>
            )}
            {data.withdrawals.map((row) => (
              <tr key={row.id} className="border-b border-ui-line/60">
                <td className="py-2 pr-3 text-ui-muted">{fmtDate(row.created_at)}</td>
                <td className="tnum py-2 pr-3 font-semibold text-ui-strong">{usd(row.amount)}</td>
                <td className="py-2 pr-3">
                  <Badge tone={WD_TONE[row.status]}>{WITHDRAWAL_STATUS[row.status]}</Badge>
                  {row.status === "rejected" && row.note && <span className="ml-2 text-[10.5px] text-ui-subtle">{row.note}</span>}
                </td>
                <td className="tnum py-2 text-ui-muted">{row.reference || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

const Stage = ({ ok }) => (ok ? <Check className="mx-auto h-3.5 w-3.5 text-[#10B981]" /> : <Minus className="mx-auto h-3.5 w-3.5 text-ui-faint" />);

function Dashboard({ data, reload }) {
  const [tab, setTab] = useState("clients");
  const { partner, month, wallet, program, links } = data;
  const progress = month.next ? Math.min(100, Math.round((month.qualified / month.next.min) * 100)) : 100;
  const TABS = [
    { id: "clients", label: "Clients parrainés" },
    { id: "history", label: "Historique mensuel" },
    { id: "withdraw", label: "Retraits" },
    { id: "beneficiary", label: "Compte bénéficiaire" },
    ...(partner.can_recruit ? [{ id: "subs", label: "Sub-IB" }] : []),
    { id: "scale", label: "Grille CPA" },
  ];
  const ledgerLabel = useMemo(
    () => ({
      month_close: "Clôture mensuelle",
      validation: "Validation",
      reconciliation: "Rapprochement",
      withdrawal_request: "Demande de retrait",
      withdrawal_paid: "Retrait payé",
      withdrawal_rejected: "Retrait refusé",
      adjustment: "Ajustement",
    }),
    []
  );
  const BUCKET = { pending: "En validation", available: "Disponible", processing: "Retrait en cours", paid: "Payé" };

  return (
    <div className="space-y-4">
      {!partner.eligible && (
        <div className="border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-4 py-2.5 text-[11.5px] text-[#F59E0B]">
          {t("Commissions suspendues")}
          {partner.eligibility_note ? ` : ${partner.eligibility_note}` : ""}. {t("Les traders qualifiés restent comptés, la validation et les retraits sont bloqués.")}
        </div>
      )}
      <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
        <Panel title="Mon niveau ce mois-ci" subtitle={fmtMonth(month.month)}>
          <div className="flex flex-wrap items-center gap-4">
            <div className="grid h-14 w-14 place-items-center border border-[#C8A96A]/40 bg-[#C8A96A]/10">
              {month.level?.key === "master" ? <Crown className="h-6 w-6 text-[#C8A96A]" /> : <Trophy className="h-6 w-6 text-[#C8A96A]" />}
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-display text-[20px] font-bold text-ui-strong">{month.level?.name ?? "Aucun niveau"}</p>
              <p className="text-[11.5px] text-ui-muted">
                {`${month.qualified} trader(s) qualifié(s) · ${usd(month.rate)} par trader`}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Commission estimée</p>
              <p className="tnum text-[22px] font-semibold text-[#10B981]">{usd(month.net)}</p>
            </div>
          </div>
          <div className="mt-4">
            <div className="flex items-center justify-between text-[10.5px] text-ui-muted">
              <span>{month.next ? `Prochain niveau : ${month.next.name} (${usd(month.next.rate)} par trader)` : "Niveau maximal atteint"}</span>
              <span className="tnum font-semibold text-ui-strong">{month.next ? `${month.qualified}/${month.next.min}` : `${month.qualified}`}</span>
            </div>
            <div className="mt-1.5 h-2 bg-ui-inset">
              <div className="h-2 bg-[#10B981] transition-[width] duration-500" style={{ width: `${progress}%` }} />
            </div>
            {month.next && <p className="mt-1.5 text-[10.5px] text-ui-subtle">{`Encore ${month.next.missing} trader(s) qualifié(s) pour passer ${month.next.name}.`}</p>}
          </div>
          {(month.master_share > 0 || month.override > 0) && (
            <p className="mt-3 text-[10.5px] text-ui-subtle">
              {`Commission brute ${usd(month.gross)}`}
              {month.master_share > 0 ? ` · ${t("part Master IB")} −${usd(month.master_share)}` : ""}
              {month.override > 0 ? ` · ${t("part Sub-IB")} +${usd(month.override)}` : ""}
            </p>
          )}
        </Panel>
        <Panel title="Mon lien de parrainage" subtitle={`Code ${partner.code} · ${partner.clicks} clic(s)`}>
          <div className="space-y-3">
            <CopyField label="Lien d'inscription" value={links.referral} />
            <CopyField label="Lien vers le site" value={links.site} />
            {links.recruit && <CopyField label="Lien de recrutement Sub-IB" value={links.recruit} />}
            {partner.master_code && <p className="text-[10.5px] text-ui-subtle">{`Sub-IB du Master IB ${partner.master_code} · part Master ${partner.master_share_pct} %`}</p>}
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Commission estimée" value={usd(wallet.estimated)} hint="Mois en cours, provisoire" />
        <StatCard label="En validation" value={usd(wallet.pending)} hint="Rapprochement et conformité" />
        <StatCard label="Disponible" value={usd(wallet.available)} hint="Retirable" tone="up" />
        <StatCard label="Commissions payées" value={usd(wallet.paid)} hint={wallet.processing > 0 ? `${usd(wallet.processing)} en cours de paiement` : "Total versé"} />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Clients inscrits" value={data.funnel.registered} />
        <StatCard label="KYC validés" value={data.funnel.kyc} />
        <StatCard label="Dépôts confirmés" value={data.funnel.deposit} />
        <StatCard label="Traders qualifiés (total)" value={data.funnel.qualified} tone="up" />
      </div>

      <div className="flex gap-1 overflow-x-auto border-b border-ui-line [scrollbar-width:none]">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`shrink-0 whitespace-nowrap px-3 py-2 text-[11px] font-semibold ${tab === item.id ? "border-b-2 border-[#10B981] text-ui-strong" : "text-ui-subtle hover:text-ui-strong"}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "clients" && (
        <Panel title="Clients parrainés" subtitle="Noms masqués. Un client est payé une seule fois, quand toutes les étapes sont validées.">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-[11.5px]">
              <thead>
                <tr className="border-b border-ui-line text-left text-[9.5px] uppercase tracking-[0.12em] text-ui-subtle">
                  <th className="py-2 pr-3 font-semibold">Client</th>
                  <th className="py-2 pr-3 font-semibold">Inscrit le</th>
                  <th className="py-2 pr-3 text-center font-semibold">KYC</th>
                  <th className="py-2 pr-3 text-center font-semibold">Dépôt</th>
                  <th className="py-2 pr-3 text-center font-semibold">Trade</th>
                  <th className="py-2 pr-3 font-semibold">Statut</th>
                  <th className="py-2 font-semibold">Qualification</th>
                </tr>
              </thead>
              <tbody>
                {data.referrals.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-ui-subtle">
                      Aucun client pour le moment : partagez votre lien pour commencer.
                    </td>
                  </tr>
                )}
                {data.referrals.map((row) => (
                  <tr key={row.id} className="border-b border-ui-line/60">
                    <td className="py-2 pr-3 text-ui-strong">
                      {row.name}
                      {row.country && <span className="ml-1.5 text-[10px] text-ui-subtle">{row.country}</span>}
                    </td>
                    <td className="py-2 pr-3 text-ui-muted">{fmtDate(row.registered_at)}</td>
                    <td className="py-2 pr-3">
                      <Stage ok={row.stages.kyc} />
                    </td>
                    <td className="py-2 pr-3">
                      <Stage ok={row.stages.deposit} />
                    </td>
                    <td className="py-2 pr-3">
                      <Stage ok={row.stages.trade} />
                    </td>
                    <td className="py-2 pr-3">
                      <Badge tone={REF_TONE[row.status]}>{REFERRAL_STATUS[row.status]}</Badge>
                    </td>
                    <td className="tnum py-2 text-[10.5px] text-ui-muted">{row.qualification_id ? `${row.qualification_id} · ${fmtDate(row.qualified_at)}` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {tab === "history" && (
        <div className="space-y-4">
          <Panel title="Performance mensuelle">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-[11.5px]">
                <thead>
                  <tr className="border-b border-ui-line text-left text-[9.5px] uppercase tracking-[0.12em] text-ui-subtle">
                    <th className="py-2 pr-3 font-semibold">Mois</th>
                    <th className="py-2 pr-3 font-semibold">Qualifiés</th>
                    <th className="py-2 pr-3 font-semibold">Niveau</th>
                    <th className="py-2 pr-3 font-semibold">Par trader</th>
                    <th className="py-2 pr-3 font-semibold">Commission</th>
                    <th className="py-2 font-semibold">Statut</th>
                  </tr>
                </thead>
                <tbody>
                  {data.history.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-4 text-center text-ui-subtle">
                        Pas encore d'historique.
                      </td>
                    </tr>
                  )}
                  {data.history.map((row) => (
                    <tr key={row.month} className="border-b border-ui-line/60">
                      <td className="py-2 pr-3 capitalize text-ui-strong">{fmtMonth(row.month)}</td>
                      <td className="tnum py-2 pr-3">{row.qualified}</td>
                      <td className="py-2 pr-3 text-ui-muted">{row.level ?? "—"}</td>
                      <td className="tnum py-2 pr-3 text-ui-muted">{usd(row.rate)}</td>
                      <td className="tnum py-2 pr-3 font-semibold text-ui-strong">{usd(row.validated_amount ?? row.net)}</td>
                      <td className="py-2">
                        <Badge tone={row.status === "validated" ? "up" : row.status === "closed" ? "warn" : "info"}>{MONTH_STATUS[row.status]}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <Panel title="Mouvements du portefeuille">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-[11.5px]">
                <tbody>
                  {data.ledger.length === 0 && (
                    <tr>
                      <td className="py-4 text-center text-ui-subtle">Aucun mouvement.</td>
                    </tr>
                  )}
                  {data.ledger.map((row) => (
                    <tr key={row.id} className="border-b border-ui-line/60">
                      <td className="py-2 pr-3 text-ui-muted">{fmtDate(row.created_at)}</td>
                      <td className="py-2 pr-3 text-ui-strong">{ledgerLabel[row.kind] ?? row.kind}</td>
                      <td className="py-2 pr-3 text-ui-muted">{BUCKET[row.bucket]}</td>
                      <td className={`tnum py-2 text-right font-semibold ${row.amount >= 0 ? "text-[#10B981]" : "text-[#EF4444]"}`}>
                        {row.amount >= 0 ? "+" : "−"}
                        {usd(Math.abs(row.amount))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}

      {tab === "withdraw" && <Withdraw data={data} onDone={reload} />}
      {tab === "beneficiary" && <Beneficiary partner={partner} onSaved={reload} />}

      {tab === "subs" && (
        <Panel title="Mes Sub-IB" subtitle="Performance du mois en cours. Les clients de vos Sub-IB restent privés.">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-[11.5px]">
              <thead>
                <tr className="border-b border-ui-line text-left text-[9.5px] uppercase tracking-[0.12em] text-ui-subtle">
                  <th className="py-2 pr-3 font-semibold">Sub-IB</th>
                  <th className="py-2 pr-3 font-semibold">Statut</th>
                  <th className="py-2 pr-3 font-semibold">Qualifiés ce mois</th>
                  <th className="py-2 pr-3 font-semibold">Niveau</th>
                  <th className="py-2 pr-3 font-semibold">Votre part</th>
                  <th className="py-2 font-semibold">Commission Master</th>
                </tr>
              </thead>
              <tbody>
                {data.subs.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-4 text-center text-ui-subtle">
                      Aucun Sub-IB : partagez votre lien de recrutement.
                    </td>
                  </tr>
                )}
                {data.subs.map((row) => (
                  <tr key={row.code} className="border-b border-ui-line/60">
                    <td className="py-2 pr-3 text-ui-strong">
                      {row.name} <span className="tnum text-[10px] text-ui-subtle">{row.code}</span>
                    </td>
                    <td className="py-2 pr-3">
                      <Badge tone={row.status === "active" ? "up" : "neutral"}>{PARTNER_STATUS[row.status]}</Badge>
                    </td>
                    <td className="tnum py-2 pr-3">{row.qualified}</td>
                    <td className="py-2 pr-3 text-ui-muted">{row.level ?? "—"}</td>
                    <td className="tnum py-2 pr-3 text-ui-muted">{row.master_share_pct} %</td>
                    <td className="tnum py-2 font-semibold text-ui-strong">{usd(row.your_share)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {tab === "scale" && (
        <Panel title="Grille CPA mensuelle" subtitle="Au passage d'un niveau, tous les traders du mois sont recalculés au nouveau tarif.">
          <LevelScale levels={program.levels} current={month.level?.key} />
          <p className="mt-3 text-[10.5px] text-ui-subtle">
            {`Qualification : KYC validé, dépôt réel confirmé d'au moins ${usd(program.min_deposit)}, un trade réel d'au moins ${program.min_trade_lots} lot. Clôture le 1er du mois, commission retirable après ${program.validation_days} jour(s) de rapprochement.`}
          </p>
        </Panel>
      )}
    </div>
  );
}

function PartnerPage() {
  const { master } = Route.useSearch();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setData(await getPartnerPortal());
      setError("");
    } catch (err) {
      setError(err?.message || "Chargement impossible");
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <AppShell>
      <PageHeader eyebrow="Programme partenaire" title="Mes commissions CPA" subtitle="Présentez des traders à Fintex Capital et soyez rémunéré pour chaque trader qualifié, avec un niveau qui progresse chaque mois." />
      {error && <p className="mb-3 border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-[11.5px] text-[#EF4444]">{error}</p>}
      {!data ? (
        <div className="flex items-center gap-2 py-10 text-[12px] text-ui-subtle">
          <Loader2 className="h-4 w-4 animate-spin" /> Chargement…
        </div>
      ) : data.staff ? (
        <Panel title="Compte de l'équipe">
          <p className="text-[12px] text-ui-muted">
            Les comptes de l'équipe ne participent pas au programme. Gérez les partenaires depuis le{" "}
            <Link to="/admin/partenaires" className="text-[#C8A96A] underline">
              back-office
            </Link>
            .
          </p>
        </Panel>
      ) : !data.partner ? (
        <Application program={data.program} master={master} onDone={load} />
      ) : data.partner.status !== "active" ? (
        <div className="grid gap-4 xl:grid-cols-[1fr_1.2fr]">
          <Panel title="Ma candidature" actions={<Badge tone={data.partner.status === "pending" ? "warn" : "down"}>{PARTNER_STATUS[data.partner.status]}</Badge>}>
            <div className="flex items-start gap-3">
              <Users className="mt-0.5 h-5 w-5 text-[#C8A96A]" />
              <p className="text-[12px] leading-relaxed text-ui-muted">
                {data.partner.status === "pending"
                  ? data.kyb?.ready
                    ? `Votre dossier (code réservé ${data.partner.code}) est complet et en cours d'examen par notre équipe conformité. Vous serez prévenu par e-mail dès son activation.`
                    : `Votre code ${data.partner.code} est réservé. Complétez les vérifications ci-contre : votre dossier sera examiné dès que tout est validé.`
                  : "Votre espace partenaire n'est pas actif. Contactez le service partenaires pour plus d'informations."}
              </p>
            </div>
          </Panel>
          {data.partner.status === "pending" && data.kyb && <Verification kyb={data.kyb} onChanged={load} />}
        </div>
      ) : (
        <Dashboard data={data} reload={load} />
      )}
    </AppShell>
  );
}
