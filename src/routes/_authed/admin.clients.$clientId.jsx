import { t } from "@/i18n/core";
import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Loader2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { adminAddClientNote, adminCreditAccount, adminGetClient, adminListClientNotes, adminSetClientStatus, adminSetSwapFree, adminSetTier } from "@/lib/admin-fns";
import { TIERS, tierOf } from "@/lib/tiers";
import { formatMoney } from "@/lib/instruments";
import { formatDate, formatDateTime } from "@/lib/format";
import { Badge, DangerButton, GhostButton, PrimaryButton, SelectField, TextField } from "@/components/app/ui";
import KycReviewList from "@/components/admin/KycReviewList";
import PaymentReviewList from "@/components/admin/PaymentReviewList";import { formatPhone } from "@/lib/phone";


export const Route = createFileRoute("/_authed/admin/clients/$clientId")({
  head: () => ({ meta: [{ title: t("Dossier client · Back-office Fintex") }] }),
  component: ClientDetail,
});

const KYC = {
  not_started: { tone: "neutral", label: "Non soumis" },
  pending: { tone: "warn", label: "En attente" },
  approved: { tone: "up", label: "Validé" },
  rejected: { tone: "down", label: "Refusé" },
};

function Field({ label, value }) {
  return (
    <div className="border-b border-ui-line/60 py-1.5">
      <p className="text-[9px] uppercase tracking-[0.14em] text-ui-subtle">{label}</p>
      <p className="text-[11.5px] text-ui-strong">{value || "—"}</p>
    </div>
  );
}

function ClientDetail() {
  const { clientId } = Route.useParams();
  const [data, setData] = useState(null);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [accountType, setAccountType] = useState("real");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setData(await adminGetClient({ data: { userId: clientId } }));
  }, [clientId]);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const credit = async (direction = 1, override) => {
    const value = override?.amount ?? Number(amount);
    if (!value) {
      toast.error("Indiquez un montant non nul");
      return;
    }
    setBusy(true);
    try {
      await adminCreditAccount({
        data: {
          userId: clientId,
          amount: Math.abs(value) * direction,
          account_type: override?.account_type ?? accountType,
          note: override?.note ?? note,
        },
      });
      toast.success(direction > 0 ? "Compte crédité" : "Compte débité");
      setAmount("");
      setNote("");
      await load();
    } catch (error) {
      toast.error(error?.message || "Opération refusée");
    } finally {
      setBusy(false);
    }
  };

  if (!data) {
    return (
      <div className="grid place-items-center py-20">
        <Loader2 className="h-5 w-5 animate-spin text-[#10B981]" />
      </div>
    );
  }

  const { user, profile, account, docs, orders, positions, transactions } = data;
  const kyc = KYC[profile?.kyc_status] ?? KYC.not_started;

  return (
    <div>
      <Link to="/admin/clients" className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-ui-subtle hover:text-ui-strong">
        <ArrowLeft className="h-3 w-3" /> Clients
      </Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-3 border border-ui-line bg-ui-panel px-4 py-3">
        <div>
          <h1 className="font-display text-[19px] font-bold text-ui-strong">{profile?.full_name || user?.full_name || "Client"}</h1>
          <p className="text-[10.5px] text-ui-subtle">
            {user?.email} · inscrit le {formatDate(user?.created_date)}
            {user?.last_login_at ? ` · dernière connexion ${formatDate(user.last_login_at)}` : ""}
          </p>
          {user?.disabled && (
            <p className="mt-1 inline-block border border-[#EF4444]/50 bg-[#EF4444]/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#EF4444]">
              Compte suspendu
            </p>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Badge tone={kyc.tone}>KYC {kyc.label}</Badge>
            <Badge tone={profile?.questionnaire_completed ? "up" : "neutral"}>
              {profile?.questionnaire_completed ? "Questionnaire validé" : "Questionnaire incomplet"}
            </Badge>
            <TierSelect userId={clientId} tier={account?.tier ?? "Prime"} onChanged={load} />
            <Badge tone={account?.account_type === "demo" ? "warn" : "up"}>
              {account?.account_type === "demo" ? "Compte démo" : "Compte réel"}
            </Badge>
            <button
              type="button"
              onClick={async () => {
                try {
                  await adminSetSwapFree({ data: { userId: clientId, swap_free: !account?.swap_free } });
                  toast.success(account?.swap_free ? "Swaps réactivés pour ce client" : "Compte sans swap activé");
                  load();
                } catch (err) {
                  toast.error(err?.message || "Modification impossible");
                }
              }}
              className={`border px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.12em] ${
                account?.swap_free ? "border-[#10B981]/50 text-[#10B981]" : "border-ui-line text-ui-muted hover:text-ui-strong"
              }`}
              title="Compte islamique : aucun swap prélevé"
            >
              {account?.swap_free ? "Sans swap ✓" : "Activer sans swap"}
            </button>
          </div>
        </div>
        <div className="text-right">
          <p className="text-[9px] uppercase tracking-[0.14em] text-ui-subtle">Solde</p>
          <p className="tnum text-[20px] font-semibold text-ui-strong">${formatMoney(account?.balance ?? 0)}</p>
          <p className="text-[9.5px] text-ui-subtle">Dépôts validés : ${formatMoney(profile?.deposit_total ?? 0)}</p>
        </div>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <section className="border border-ui-line bg-ui-panel px-4 py-3">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Dossier KYC</p>
          <div className="mt-2 grid grid-cols-2 gap-x-4">
            <Field label="Pays" value={profile?.country} />
            <Field label="Nationalité" value={profile?.nationality} />
            <Field label="Téléphone" value={profile?.phone ? formatPhone(profile.phone) : profile?.phone} />
            <Field label="Naissance" value={profile?.date_of_birth} />
            <Field label="Ville" value={profile?.city} />
            <Field label="Code postal" value={profile?.postal_code} />
            <Field label="Adresse" value={profile?.address} />
            <Field label="Pièce" value={profile?.id_number} />
            <Field label="Profession" value={profile?.occupation} />
            <Field label="Situation" value={profile?.employment_status} />
            <Field label="Revenu" value={profile?.annual_income} />
            <Field label="Origine des fonds" value={profile?.source_of_funds} />
            <Field label="Expérience" value={profile?.trading_experience} />
            <Field label="Profil de risque" value={profile?.risk_tolerance} />
          </div>
        </section>

        <section className="border border-ui-line bg-ui-panel">
          <div className="flex items-center justify-between border-b border-ui-line px-4 py-2.5">
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Documents d'identité</p>
            <span className="text-[9.5px] text-ui-faint">{docs.length} document(s)</span>
          </div>
          <KycReviewList docs={docs} onReviewed={load} compact />
        </section>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <section className="border border-ui-line bg-ui-panel">
          <div className="border-b border-ui-line px-4 py-2.5">
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Dépôts & retraits</p>
          </div>
          <PaymentReviewList orders={orders} onReviewed={load} showClient={false} />
        </section>

        <section className="border border-ui-line bg-ui-panel px-4 py-3">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Créditer le compte</p>
          <p className="mt-1 text-[10px] leading-relaxed text-ui-subtle">
            Crédit immédiat en USD, journalisé et notifié au client. Un compte démo peut recevoir 25 000 $ en un
            clic ; un dépôt réel validé bascule automatiquement le compte en réel.
          </p>
          <div className="mt-2 space-y-2">
            <TextField label="Montant (USD)" type="number" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="25000" />
            <SelectField label="Type de compte" value={accountType} onChange={(event) => setAccountType(event.target.value)}>
              <option value="real">Compte réel</option>
              <option value="demo">Compte démo</option>
            </SelectField>
            <TextField label="Motif" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Crédit démo / correction desk" />
            <div className="grid grid-cols-2 gap-2">
              <PrimaryButton onClick={() => credit(1)} disabled={busy}>
                {busy ? "…" : "Créditer"}
              </PrimaryButton>
              <DangerButton onClick={() => credit(-1)} disabled={busy}>
                Débiter
              </DangerButton>
            </div>
            <GhostButton
              className="w-full"
              disabled={busy}
              onClick={() => credit(1, { amount: 25000, account_type: "demo", note: "Crédit démo initial" })}
            >
              Crédit démo 25 000 $
            </GhostButton>
          </div>
        </section>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <section className="border border-ui-line bg-ui-panel">
          <p className="border-b border-ui-line px-4 py-2.5 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">
            Positions récentes
          </p>
          {positions.length === 0 ? (
            <p className="px-4 py-5 text-center text-[11px] text-ui-subtle">Aucune position.</p>
          ) : (
            positions.slice(0, 8).map((position) => (
              <div key={position.id} className="flex items-center justify-between gap-2 border-b border-ui-line/60 px-4 py-2 last:border-0">
                <div>
                  <p className="text-[11px] font-semibold text-ui-strong">{position.symbol}</p>
                  <p className="text-[9.5px] text-ui-subtle">
                    {position.side === "buy" ? "Achat" : "Vente"} {position.lots} lot(s) · {position.status}
                  </p>
                </div>
                <p className={`tnum text-[11px] ${(position.pnl ?? 0) >= 0 ? "text-[#10B981]" : "text-[#EF4444]"}`}>
                  {position.pnl != null ? `$${formatMoney(position.pnl)}` : "—"}
                </p>
              </div>
            ))
          )}
        </section>

        <section className="border border-ui-line bg-ui-panel">
          <p className="border-b border-ui-line px-4 py-2.5 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">
            Transactions récentes
          </p>
          {transactions.length === 0 ? (
            <p className="px-4 py-5 text-center text-[11px] text-ui-subtle">Aucune transaction.</p>
          ) : (
            transactions.slice(0, 8).map((tx) => (
              <div key={tx.id} className="flex items-center justify-between gap-2 border-b border-ui-line/60 px-4 py-2 last:border-0">
                <div>
                  <p className="text-[11px] font-semibold capitalize text-ui-strong">{tx.type}</p>
                  <p className="text-[9.5px] text-ui-subtle">{formatDateTime(tx.created_date)} · {tx.reference}</p>
                </div>
                <div className="text-right">
                  <p className="tnum text-[11px] text-ui-strong">${formatMoney(Math.abs(tx.amount))}</p>
                  <p className="text-[9px] uppercase tracking-[0.1em] text-ui-subtle">{tx.status}</p>
                </div>
              </div>
            ))
          )}
        </section>
      </div>
      <ClientControls clientId={clientId} user={user} onChanged={load} />
    </div>
  );
}
// Account type assigned by the desk (Prime / Pro / Elite): the client's next orders use that tier's spreads.
function TierSelect({ userId, tier, onChanged }) {
  const [busy, setBusy] = useState(false);
  const change = async (event) => {
    const next = event.target.value;
    setBusy(true);
    try {
      await adminSetTier({ data: { userId, tier: next } });
      toast.success(`Compte ${tierOf(next).name} attribué`);
      await onChanged();
    } catch (error) {
      toast.error(error?.message || "Modification impossible");
    } finally {
      setBusy(false);
    }
  };
  return (
    <label className="inline-flex items-center gap-1.5 border border-[#3B82F6]/40 bg-[#3B82F6]/10 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.12em] text-[#1D4ED8] dark:text-[#93C5FD]">
      {t("Type de compte")}
      <select
        value={tierOf(tier).key}
        disabled={busy}
        onChange={change}
        className="bg-transparent text-[10px] font-bold uppercase text-ui-strong outline-none"
        aria-label={t("Type de compte")}
      >
        {TIERS.map((item) => (
          <option key={item.key} value={item.key} className="bg-ui-inset">
            {item.name}
          </option>
        ))}
      </select>
    </label>
  );
}

// Account suspension and internal notes (desk only).
function ClientControls({ clientId, user, onChanged }) {
  const [notes, setNotes] = useState([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const loadNotes = useCallback(async () => {
    try {
      setNotes(await adminListClientNotes({ data: { userId: clientId } }));
    } catch {
      setNotes([]);
    }
  }, [clientId]);
  useEffect(() => {
    loadNotes();
  }, [loadNotes]);

  const toggle = async () => {
    const disabled = !user?.disabled;
    const reason = disabled ? window.prompt("Motif de la suspension (journal d'audit) :") : "";
    if (disabled && reason === null) return;
    setBusy(true);
    try {
      await adminSetClientStatus({ data: { userId: clientId, disabled, reason: reason || undefined } });
      toast.success(disabled ? "Compte suspendu : le client est déconnecté." : "Compte réactivé");
      await onChanged();
    } catch (err) {
      toast.error(err?.message || "Action impossible");
    } finally {
      setBusy(false);
    }
  };
  const addNote = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      await adminAddClientNote({ data: { userId: clientId, text } });
      setText("");
      await loadNotes();
    } catch (err) {
      toast.error(err?.message || "Note non enregistrée");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_2fr]">
      <section className="border border-ui-line bg-ui-panel px-4 py-3">
        <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Statut du compte</p>
        <p className="mt-2 text-[11px] leading-relaxed text-ui-muted">
          Un compte suspendu ne peut plus se connecter ; ses sessions sont fermées immédiatement. Les positions et les fonds restent
          en l'état.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={toggle}
          className={`mt-3 border px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] disabled:opacity-40 ${
            user?.disabled ? "border-[#10B981]/50 text-[#10B981]" : "border-[#EF4444]/50 text-[#EF4444]"
          }`}
        >
          {user?.disabled ? "Réactiver le compte" : "Suspendre le compte"}
        </button>
      </section>
      <section className="border border-ui-line bg-ui-panel px-4 py-3">
        <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Notes internes (invisibles pour le client)</p>
        <div className="mt-2 flex gap-2">
          <input
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Appel, document manquant, suspicion de fraude…"
            className="w-full border border-ui-line bg-ui-inset px-2 py-1.5 text-[11.5px] text-ui-strong focus:outline-none"
          />
          <button type="button" disabled={busy || !text.trim()} onClick={addNote} className="shrink-0 border border-[#C8A96A]/50 px-3 text-[10.5px] font-semibold uppercase text-[#C8A96A] disabled:opacity-40">
            Ajouter
          </button>
        </div>
        <div className="mt-2 max-h-[220px] space-y-1.5 overflow-y-auto">
          {notes.length === 0 && <p className="text-[10.5px] text-ui-faint">Aucune note.</p>}
          {notes.map((note) => (
            <div key={note.id} className="border-l-2 border-[#C8A96A]/40 pl-2">
              <p className="whitespace-pre-wrap text-[11px] text-ui-body">{note.text}</p>
              <p className="text-[9.5px] text-ui-faint">
                {note.author_email} · {formatDate(note.created_date)}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
