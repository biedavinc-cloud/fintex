import { t, uiLocale } from "@/i18n/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Check, Copy, KeyRound, Plug, RefreshCw, RotateCcw, Send, ShieldAlert, Trash2, X } from "lucide-react";
import { toast } from "@/lib/toast";
import {
  crmApiLog,
  crmCreateApiKey,
  crmDeleteConnection,
  crmListApprovals,
  crmOutbox,
  crmOverview,
  crmRedeliver,
  crmResolveApproval,
  crmRevokeApiKey,
  crmRotateSecret,
  crmSaveConnection,
  crmSaveWhatsapp,
  crmTestConnection,
} from "@/lib/crm-fns";
import { CRM_EVENT_GROUPS, CRM_SCOPES } from "@/lib/crm/catalog";
import { Badge, GhostButton, PrimaryButton, SelectField, TextField } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/admin/crm")({
  head: () => ({ meta: [{ title: t("Connecteurs CRM · Back-office Fintex") }] }),
  component: CrmAdmin,
});

const fmt = (value) => (value ? new Date(value).toLocaleString(uiLocale(), { dateStyle: "short", timeStyle: "medium" }) : "—");
const TABS = [
  ["connections", "Connexions"],
  ["approvals", "Demandes CRM à confirmer"],
  ["outbox", "Événements envoyés"],
  ["api", "Journal API"],
  ["whatsapp", "WhatsApp Business"],
  ["docs", "Documentation API"],
];

const EMPTY = {
  name: "",
  provider: "atlas",
  company: "Fintex Capital",
  company_tag: "",
  enabled: true,
  webhook_url: "",
  events: [],
  auth_mode: "bearer",
  auth_header: "",
  auth_token: "",
  payload_format: "envelope",
  finance_mode: "desk_confirm",
  allowed_ips: "",
  webhook_role: "agent",
};

function Secret({ label, value }) {
  return (
    <div className="mt-2 border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#F59E0B]">{label} · affiché une seule fois</p>
      <div className="mt-1 flex items-center gap-2">
        <code className="min-w-0 flex-1 break-all text-[11.5px] text-ui-strong">{value}</code>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(value);
            toast.success("Copié");
          }}
          className="shrink-0 text-[#10B981]"
          aria-label="Copier"
        >
          <Copy className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

function CrmAdmin() {
  const [tab, setTab] = useState("connections");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setData(await crmOverview());
      setError("");
    } catch (err) {
      setError(err?.message || "Chargement impossible");
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <p className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#C8A96A]">Intégrations</p>
      <h1 className="mt-1 font-display text-[22px] font-bold text-ui-strong">Connecteurs CRM</h1>
      <p className="mt-1 max-w-[820px] text-[11.5px] leading-relaxed text-ui-muted">
        Synchronisation bidirectionnelle avec Atlas CRM et tout CRM tiers : la plateforme pousse chaque événement (clients, KYC, dépôts, retraits,
        trades, soldes, présence en ligne, notes, tâches, messages) sous forme de webhooks signés et rejoués en cas d'échec ; vos agents agissent
        depuis le CRM via l'API REST Fintex, avec des clés à permissions (agent, manager, administrateur) et un journal complet.
      </p>
      {error && <p className="mt-3 text-[11px] text-[#EF4444]">{error}</p>}

      <div className="mt-4 flex flex-wrap gap-1 border-b border-ui-line">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`-mb-px border-b-2 px-3 py-2 text-[11px] font-semibold ${tab === key ? "border-[#10B981] text-ui-strong" : "border-transparent text-ui-subtle hover:text-ui-strong"}`}
          >
            {label}
            {key === "approvals" && data?.pendingApprovals ? (
              <span className="ml-1.5 bg-[#F59E0B] px-1.5 text-[9.5px] font-bold text-[#1A1200]">{data.pendingApprovals}</span>
            ) : null}
          </button>
        ))}
      </div>

      <div className="mt-4">
        {tab === "connections" && <Connections data={data} reload={load} />}
        {tab === "approvals" && <Approvals reload={load} />}
        {tab === "outbox" && <Outbox connections={data?.connections ?? []} />}
        {tab === "api" && <ApiJournal connections={data?.connections ?? []} />}
        {tab === "whatsapp" && <Whatsapp data={data} reload={load} />}
        {tab === "docs" && <Docs />}
      </div>
    </div>
  );
}

function Connections({ data, reload }) {
  const [editing, setEditing] = useState(null);
  const [secrets, setSecrets] = useState(null);
  const [busy, setBusy] = useState("");
  const [newKey, setNewKey] = useState(null);
  const [keyForm, setKeyForm] = useState({ role: "agent", label: "" });
  if (!data) return <p className="text-[11px] text-ui-subtle">Chargement…</p>;

  const save = async () => {
    setBusy("save");
    try {
      const result = await crmSaveConnection({ data: { ...editing, events: editing.events ?? [] } });
      if (result.secrets) setSecrets({ connectionId: result.connection.id, ...result.secrets });
      toast.success("Connexion enregistrée");
      setEditing(null);
      await reload();
    } catch (err) {
      toast.error(err?.message || "Enregistrement impossible");
    } finally {
      setBusy("");
    }
  };

  const test = async (connection) => {
    setBusy(`test:${connection.id}`);
    try {
      const result = await crmTestConnection({ data: { id: connection.id } });
      if (result.ok) toast.success(`Le CRM a confirmé la réception (HTTP ${result.status}).`);
      else toast.error(`Échec : ${result.status ?? "réseau"} ${result.error ?? ""}`.trim());
      await reload();
    } catch (err) {
      toast.error(err?.message || "Test impossible");
    } finally {
      setBusy("");
    }
  };

  // The name is optional: without one the key is named after the connection and its role.
  const createKey = async (connection) => {
    if (busy) return;
    const label = (keyForm.label.trim() || `${connection.name} · ${data.roles[keyForm.role]?.label ?? keyForm.role}`).slice(0, 60);
    setBusy(`key:${connection.id}`);
    try {
      const result = await crmCreateApiKey({ data: { id: connection.id, role: keyForm.role, label, expires_days: 0 } });
      setNewKey({ connectionId: connection.id, token: result.token });
      setKeyForm({ role: "agent", label: "" });
      toast.success("Clé API créée : copiez-la maintenant, elle ne sera plus affichée.");
      await reload();
      setTimeout(() => document.getElementById(`new-key-${connection.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
    } catch (err) {
      toast.error(err?.message || "Création impossible");
    } finally {
      setBusy("");
    }
  };

  const remove = async (connection) => {
    const keys = (connection.api_keys ?? []).filter((key) => !key.revoked).length;
    const message = `Supprimer la connexion « ${connection.name} » ? ${keys ? `Ses ${keys} clé(s) API cesseront de fonctionner immédiatement. ` : ""}Les événements non envoyés seront annulés. Cette action est définitive.`;
    if (!window.confirm(t(message))) return;
    setBusy(`del:${connection.id}`);
    try {
      await crmDeleteConnection({ data: { id: connection.id } });
      toast.success(`Connexion « ${connection.name} » supprimée`);
      await reload();
    } catch (err) {
      toast.error(err?.message || "Suppression impossible");
    } finally {
      setBusy("");
    }
  };

  const rotate = async (connection, which) => {
    try {
      const { value } = await crmRotateSecret({ data: { id: connection.id, which } });
      setSecrets({ connectionId: connection.id, [which]: value });
    } catch (err) {
      toast.error(err?.message || "Rotation impossible");
    }
  };

  const statsFor = (id) => {
    const rows = (data.stats ?? []).filter((row) => row.connection_id === id);
    const count = (status) => rows.find((row) => row.status === status)?.n ?? 0;
    return { delivered: count("delivered"), pending: count("pending"), failed: count("failed") };
  };

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <PrimaryButton onClick={() => setEditing({ ...EMPTY, events: [] })}>
          <Plug className="mr-1.5 inline h-3.5 w-3.5" /> Connecter un CRM
        </PrimaryButton>
      </div>

      {editing && <ConnectionForm value={editing} onChange={setEditing} onSave={save} onCancel={() => setEditing(null)} busy={busy === "save"} providers={data.providers} />}

      {data.connections.length === 0 && !editing && (
        <p className="border border-dashed border-ui-line px-4 py-8 text-center text-[11.5px] text-ui-subtle">
          Aucun CRM connecté. Le webhook unique de « Paramètres & CRM » reste actif s'il est configuré.
        </p>
      )}

      {data.connections.map((connection) => {
        const stats = statsFor(connection.id);
        const provider = data.providers.find((item) => item.id === connection.provider);
        return (
          <div key={connection.id} className="border border-ui-line bg-ui-panel">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ui-line px-4 py-3">
              <div>
                <p className="flex items-center gap-2 text-[13px] font-bold text-ui-strong">
                  {connection.name}
                  <Badge tone={connection.enabled ? "up" : "neutral"}>{connection.enabled ? "Active" : "Désactivée"}</Badge>
                  <Badge tone={connection.finance_mode === "direct" ? "warn" : "info"}>
                    {connection.finance_mode === "direct" ? "Actions sensibles directes" : "Confirmation du desk"}
                  </Badge>
                </p>
                <p className="mt-0.5 text-[10.5px] text-ui-subtle">
                  {provider?.label ?? connection.provider} · {connection.company || "—"}
                  {connection.company_tag ? ` · périmètre « ${connection.company_tag} »` : ""} · webhook {connection.webhook_url || "non défini"}
                </p>
                <p className="mt-0.5 text-[10.5px] text-ui-subtle">
                  7 jours : {stats.delivered} livrés · {stats.pending} en attente · {stats.failed} en échec · dernier envoi {fmt(connection.last_delivery_at)} (
                  {connection.last_delivery_status ?? "—"})
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <GhostButton onClick={() => test(connection)} disabled={busy === `test:${connection.id}`}>
                  <Send className="mr-1 inline h-3 w-3" /> {busy === `test:${connection.id}` ? "Test…" : "Tester"}
                </GhostButton>
                <GhostButton onClick={() => setEditing({ ...EMPTY, ...connection, auth_token: "" })}>Modifier</GhostButton>
                <GhostButton onClick={() => rotate(connection, "signing_secret")}>
                  <RotateCcw className="mr-1 inline h-3 w-3" /> Secret de signature
                </GhostButton>
                <GhostButton onClick={() => rotate(connection, "inbound_secret")}>
                  <RotateCcw className="mr-1 inline h-3 w-3" /> Secret entrant
                </GhostButton>
                <GhostButton onClick={() => remove(connection)} disabled={busy === `del:${connection.id}`} className="!border-[#EF4444]/40 !text-[#EF4444]">
                  <Trash2 className="mr-1 inline h-3 w-3" /> {busy === `del:${connection.id}` ? "Suppression…" : "Supprimer"}
                </GhostButton>
              </div>
            </div>

            {secrets?.connectionId === connection.id && (
              <div className="px-4 pb-2 pt-1">
                {secrets.signing_secret && <Secret label="Secret de signature des webhooks (X-Fintex-Signature)" value={secrets.signing_secret} />}
                {secrets.inbound_secret && <Secret label="Secret des commandes signées (webhook entrant)" value={secrets.inbound_secret} />}
              </div>
            )}

            <div className="px-4 py-3">
              <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">
                <KeyRound className="h-3 w-3" /> Clés API du CRM
              </p>
              {newKey?.connectionId === connection.id && (
                <div id={`new-key-${connection.id}`}>
                  <Secret label="Clé API à coller dans le CRM" value={newKey.token} />
                </div>
              )}
              <div className="mt-2 divide-y divide-ui-line border border-ui-line">
                {connection.api_keys.length === 0 && <p className="px-3 py-2 text-[11px] text-ui-subtle">Aucune clé.</p>}
                {connection.api_keys.map((key) => (
                  <div key={key.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <div>
                      <p className="text-[11.5px] font-semibold text-ui-strong">
                        {key.label} <span className="font-normal text-ui-subtle">· {data.roles[key.role]?.label ?? key.role}</span>
                      </p>
                      <p className="text-[10px] text-ui-subtle">
                        {key.prefix}… · créée {fmt(key.created_at)} · dernière utilisation {fmt(key.last_used_at)}
                      </p>
                    </div>
                    {key.revoked ? (
                      <Badge tone="neutral">Révoquée</Badge>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          await crmRevokeApiKey({ data: { id: connection.id, keyId: key.id } });
                          toast.success("Clé révoquée");
                          reload();
                        }}
                        className="text-[10.5px] font-semibold text-[#EF4444]"
                      >
                        Révoquer
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <TextField label="Nom de la clé (optionnel)" value={keyForm.label} onChange={(event) => setKeyForm({ ...keyForm, label: event.target.value })} placeholder={`${connection.name} · ${data.roles[keyForm.role]?.label ?? ""}`} />
                <SelectField label="Rôle" value={keyForm.role} onChange={(event) => setKeyForm({ ...keyForm, role: event.target.value })}>
                  {Object.entries(data.roles).map(([key, role]) => (
                    <option key={key} value={key}>
                      {role.label}
                    </option>
                  ))}
                </SelectField>
                <PrimaryButton onClick={() => createKey(connection)} disabled={busy === `key:${connection.id}`}>{busy === `key:${connection.id}` ? "Création…" : "Créer la clé"}</PrimaryButton>
              </div>
              <p className="mt-1.5 text-[10px] leading-relaxed text-ui-subtle">
                {data.roles[keyForm.role]?.scopes.map((scope) => CRM_SCOPES[scope]).join(" · ")}
              </p>
              <p className="mt-1 text-[10px] text-ui-subtle">
                Commandes signées : POST {typeof window !== "undefined" ? window.location.origin : ""}/api/crm/v1/webhook/{connection.id}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ConnectionForm({ value, onChange, onSave, onCancel, busy, providers }) {
  const set = (key) => (event) => onChange({ ...value, [key]: event.target.type === "checkbox" ? event.target.checked : event.target.value });
  const toggleEvent = (event) =>
    onChange({ ...value, events: value.events.includes(event) ? value.events.filter((item) => item !== event) : [...value.events, event] });
  const provider = providers.find((item) => item.id === value.provider);
  return (
    <div className="border border-[#10B981]/40 bg-ui-panel px-4 py-4">
      <p className="text-[12px] font-bold text-ui-strong">{value.id ? "Modifier la connexion" : "Nouvelle connexion CRM"}</p>
      <p className="mt-0.5 text-[10.5px] text-ui-subtle">{provider?.description}</p>
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        <SelectField label="CRM" value={value.provider} onChange={set("provider")}>
          {providers.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </SelectField>
        <TextField label="Nom de la connexion" value={value.name} onChange={set("name")} placeholder="Atlas · desk principal" />
        <TextField label="Société de courtage" value={value.company} onChange={set("company")} />
        <TextField label="URL de webhook du CRM (https)" value={value.webhook_url} onChange={set("webhook_url")} placeholder="https://…" className="md:col-span-2" />
        <TextField label="Périmètre client (étiquette, optionnel)" value={value.company_tag} onChange={set("company_tag")} placeholder="ex. vip" hint="Vide = tous les clients" />
        <SelectField label="Authentification sortante" value={value.auth_mode} onChange={set("auth_mode")}>
          <option value="none">Signature HMAC seule</option>
          <option value="bearer">Bearer token + signature</option>
          <option value="header">En-tête personnalisé + signature</option>
        </SelectField>
        {value.auth_mode === "header" && <TextField label="Nom de l'en-tête" value={value.auth_header} onChange={set("auth_header")} placeholder="X-Api-Key" />}
        {value.auth_mode !== "none" && (
          <TextField label={value.id ? "Jeton du CRM (laisser vide pour conserver)" : "Jeton fourni par le CRM"} type="password" value={value.auth_token} onChange={set("auth_token")} />
        )}
        <SelectField label="Format" value={value.payload_format} onChange={set("payload_format")}>
          <option value="envelope">Enveloppe JSON (recommandé)</option>
          <option value="flat">Champs à plat (no-code)</option>
        </SelectField>
        <SelectField label="Actions sensibles depuis le CRM" value={value.finance_mode} onChange={set("finance_mode")}>
          <option value="desk_confirm">Confirmées par le back-office (recommandé)</option>
          <option value="direct">Exécutées directement (super admin)</option>
        </SelectField>
        <SelectField label="Rôle des commandes signées" value={value.webhook_role} onChange={set("webhook_role")}>
          <option value="agent">Agent</option>
          <option value="manager">Manager</option>
          <option value="admin">Administrateur CRM</option>
        </SelectField>
        <TextField label="IP autorisées pour l'API (optionnel)" value={value.allowed_ips} onChange={set("allowed_ips")} placeholder="203.0.113.4, 198.51.100.7" />
        <label className="flex items-center gap-2 text-[11.5px] text-ui-body">
          <input type="checkbox" checked={value.enabled} onChange={set("enabled")} /> Connexion active
        </label>
      </div>
      <p className="mt-4 text-[10px] font-semibold uppercase tracking-[0.14em] text-ui-subtle">Événements envoyés (aucun coché = tous)</p>
      <div className="mt-2 grid gap-3 md:grid-cols-3">
        {CRM_EVENT_GROUPS.map((group) => (
          <div key={group.group}>
            <p className="text-[10.5px] font-semibold text-ui-strong">{group.group}</p>
            {group.events.map((event) => (
              <label key={event} className="mt-1 flex items-center gap-1.5 text-[11px] text-ui-muted">
                <input type="checkbox" checked={value.events.includes(event)} onChange={() => toggleEvent(event)} />
                <code>{event}</code>
              </label>
            ))}
          </div>
        ))}
      </div>
      <div className="mt-4 flex gap-2">
        <PrimaryButton onClick={onSave} disabled={busy}>
          {busy ? "Enregistrement…" : "Enregistrer"}
        </PrimaryButton>
        <GhostButton onClick={onCancel}>Annuler</GhostButton>
      </div>
    </div>
  );
}

const ACTION_LABEL = {
  "kyc.review": "Décision KYC",
  "payments.review": "Dépôt / retrait",
  "accounts.credit": "Crédit / débit de compte",
  "clients.status": "Statut du client",
};

function Approvals({ reload }) {
  const [rows, setRows] = useState(null);
  const [notes, setNotes] = useState({});
  const load = useCallback(async () => setRows(await crmListApprovals().catch(() => [])), []);
  useEffect(() => {
    load();
  }, [load]);
  const decide = async (row, decision) => {
    try {
      const outcome = await crmResolveApproval({ data: { id: row.id, decision, note: notes[row.id] ?? "" } });
      if (outcome.status === "executed") toast.success("Exécuté sur la plateforme et confirmé au CRM.");
      else if (outcome.status === "failed") toast.error(`Refusé par la plateforme : ${outcome.error}`);
      else toast.success("Demande refusée, le CRM est informé.");
      await load();
      reload();
    } catch (err) {
      toast.error(err?.message || "Décision impossible");
    }
  };
  if (!rows) return <p className="text-[11px] text-ui-subtle">Chargement…</p>;
  return (
    <div className="border border-ui-line bg-ui-panel">
      <p className="flex items-center gap-1.5 border-b border-ui-line px-4 py-2.5 text-[10.5px] text-ui-muted">
        <ShieldAlert className="h-3.5 w-3.5 text-[#F59E0B]" /> Actions sensibles demandées depuis un CRM : elles ne sont exécutées qu'après votre confirmation, avec les
        contrôles de la plateforme (statut, double validation, KYC, solde), puis le résultat réel est renvoyé au CRM.
      </p>
      {rows.length === 0 && <p className="px-4 py-8 text-center text-[11.5px] text-ui-subtle">Aucune demande.</p>}
      {rows.map((row) => (
        <div key={row.id} className="flex flex-wrap items-start justify-between gap-3 border-b border-ui-line px-4 py-3 last:border-0">
          <div className="min-w-0">
            <p className="text-[12px] font-semibold text-ui-strong">
              {ACTION_LABEL[row.action] ?? row.action} · {row.client_email}{" "}
              <Badge tone={row.status === "pending" ? "warn" : row.status === "executed" ? "up" : row.status === "failed" ? "down" : "neutral"}>{row.status}</Badge>
            </p>
            <p className="mt-0.5 text-[10.5px] text-ui-subtle">
              {row.connection_name} · agent {row.agent ?? "—"} · {fmt(row.requested_at ?? row.created_date)}
              {row.resolved_by ? ` · traité par ${row.resolved_by} le ${fmt(row.resolved_at)}` : ""}
            </p>
            <code className="mt-1 block max-w-[640px] break-all text-[10.5px] text-ui-muted">{JSON.stringify(row.input)}</code>
            {row.error && <p className="mt-1 text-[10.5px] text-[#EF4444]">{row.error}</p>}
          </div>
          {row.status === "pending" && (
            <div className="flex flex-wrap items-end gap-2">
              <TextField label="Note" value={notes[row.id] ?? ""} onChange={(event) => setNotes({ ...notes, [row.id]: event.target.value })} />
              <PrimaryButton onClick={() => decide(row, "confirm")}>
                <Check className="mr-1 inline h-3 w-3" /> Confirmer
              </PrimaryButton>
              <GhostButton onClick={() => decide(row, "decline")}>
                <X className="mr-1 inline h-3 w-3" /> Refuser
              </GhostButton>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function Outbox({ connections }) {
  const [rows, setRows] = useState(null);
  const [filter, setFilter] = useState({ connectionId: "", status: "" });
  const names = useMemo(() => Object.fromEntries([...connections.map((c) => [c.id, c.name]), ["legacy", "Webhook (paramètres)"]]), [connections]);
  const load = useCallback(async () => {
    setRows(await crmOutbox({ data: { connectionId: filter.connectionId || undefined, status: filter.status || undefined } }).catch(() => []));
  }, [filter]);
  useEffect(() => {
    load();
  }, [load]);
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-end gap-2">
        <SelectField label="Connexion" value={filter.connectionId} onChange={(event) => setFilter({ ...filter, connectionId: event.target.value })}>
          <option value="">Toutes</option>
          {Object.entries(names).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </SelectField>
        <SelectField label="Statut" value={filter.status} onChange={(event) => setFilter({ ...filter, status: event.target.value })}>
          <option value="">Tous</option>
          <option value="delivered">Livrés</option>
          <option value="pending">En attente</option>
          <option value="failed">En échec</option>
        </SelectField>
        <GhostButton onClick={load}>
          <RefreshCw className="mr-1 inline h-3 w-3" /> Actualiser
        </GhostButton>
      </div>
      <div className="overflow-x-auto border border-ui-line bg-ui-panel">
        <table className="w-full text-left text-[11px]">
          <thead className="border-b border-ui-line text-[9.5px] uppercase tracking-[0.12em] text-ui-subtle">
            <tr>
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2">Événement</th>
              <th className="px-3 py-2">Client</th>
              <th className="px-3 py-2">Connexion</th>
              <th className="px-3 py-2">Statut</th>
              <th className="px-3 py-2">Réponse CRM</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {(rows ?? []).map((row) => (
              <tr key={row.id} className="border-b border-ui-line/60 last:border-0">
                <td className="px-3 py-2 text-ui-subtle">{fmt(row.created_at)}</td>
                <td className="px-3 py-2 font-semibold text-ui-strong">{row.event}</td>
                <td className="px-3 py-2 text-ui-muted">{row.client_email ?? "—"}</td>
                <td className="px-3 py-2 text-ui-muted">{names[row.connection_id] ?? row.connection_id}</td>
                <td className="px-3 py-2">
                  <Badge tone={row.status === "delivered" ? "up" : row.status === "failed" ? "down" : "warn"}>
                    {row.status} · {row.attempts}
                  </Badge>
                </td>
                <td className="max-w-[260px] truncate px-3 py-2 text-ui-subtle" title={row.last_error ?? ""}>
                  {row.last_status ?? "—"} {row.last_error ?? ""}
                </td>
                <td className="px-3 py-2">
                  {row.status !== "delivered" && (
                    <button
                      type="button"
                      className="text-[10.5px] font-semibold text-[#10B981]"
                      onClick={async () => {
                        try {
                          const { ok } = await crmRedeliver({ data: { id: Number(row.id) } });
                          if (ok) toast.success("Livré");
                          else toast.error("Le CRM a encore refusé l'envoi");
                        } catch (err) {
                          toast.error(err?.message || "Renvoi impossible");
                        }
                        load();
                      }}
                    >
                      Renvoyer
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows?.length === 0 && <p className="px-4 py-6 text-center text-[11px] text-ui-subtle">Aucun événement.</p>}
      </div>
    </div>
  );
}

function ApiJournal({ connections }) {
  const [rows, setRows] = useState(null);
  const names = Object.fromEntries(connections.map((c) => [c.id, c.name]));
  useEffect(() => {
    crmApiLog({ data: {} })
      .then(setRows)
      .catch(() => setRows([]));
  }, []);
  return (
    <div className="overflow-x-auto border border-ui-line bg-ui-panel">
      <table className="w-full text-left text-[11px]">
        <thead className="border-b border-ui-line text-[9.5px] uppercase tracking-[0.12em] text-ui-subtle">
          <tr>
            <th className="px-3 py-2">Date</th>
            <th className="px-3 py-2">Connexion · agent</th>
            <th className="px-3 py-2">Requête</th>
            <th className="px-3 py-2">Action</th>
            <th className="px-3 py-2">Statut</th>
            <th className="px-3 py-2">IP</th>
          </tr>
        </thead>
        <tbody>
          {(rows ?? []).map((row) => (
            <tr key={row.id} className="border-b border-ui-line/60 last:border-0">
              <td className="px-3 py-2 text-ui-subtle">{fmt(row.created_at)}</td>
              <td className="px-3 py-2 text-ui-muted">
                {names[row.connection_id] ?? row.connection_id ?? "—"} · {row.agent ?? "—"}
              </td>
              <td className="px-3 py-2 font-mono text-ui-strong">
                {row.method} {row.path}
              </td>
              <td className="px-3 py-2 text-ui-muted">{row.action ?? "—"}</td>
              <td className="px-3 py-2">
                <Badge tone={row.status < 300 ? "up" : row.status < 500 ? "warn" : "down"}>{row.status}</Badge>
                {row.error && <span className="ml-1.5 text-ui-subtle">{row.error}</span>}
              </td>
              <td className="px-3 py-2 text-ui-subtle">{row.ip ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows?.length === 0 && <p className="px-4 py-6 text-center text-[11px] text-ui-subtle">Aucun appel.</p>}
    </div>
  );
}

function Whatsapp({ data, reload }) {
  const [form, setForm] = useState({ phone_number_id: "", access_token: "" });
  const [busy, setBusy] = useState(false);
  return (
    <div className="max-w-[640px] border border-ui-line bg-ui-panel px-4 py-4">
      <p className="text-[12px] font-bold text-ui-strong">WhatsApp Business (Cloud API de Meta)</p>
      <p className="mt-1 text-[11px] leading-relaxed text-ui-muted">
        Une fois connecté, vos agents envoient des messages WhatsApp aux traders depuis le CRM (POST /clients/:id/messages, canal whatsapp). Hors
        fenêtre de 24 h après le dernier message du client, Meta n'accepte que des modèles approuvés.
      </p>
      <p className="mt-2 text-[11px]">
        Statut :{" "}
        {data?.whatsapp?.configured ? <Badge tone="up">Connecté · {data.whatsapp.phone_number_id}</Badge> : <Badge tone="neutral">Non connecté</Badge>}
      </p>
      <div className="mt-3 grid gap-2">
        <TextField label="Phone number ID" value={form.phone_number_id} onChange={(event) => setForm({ ...form, phone_number_id: event.target.value })} />
        <TextField label="Jeton d'accès permanent (System User)" type="password" value={form.access_token} onChange={(event) => setForm({ ...form, access_token: event.target.value })} />
      </div>
      <PrimaryButton
        className="mt-3"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const result = await crmSaveWhatsapp({ data: form });
            toast.success(`Connecté : ${result.verified_name || ""} ${result.display_phone_number || ""}`.trim());
            setForm({ phone_number_id: "", access_token: "" });
            reload();
          } catch (err) {
            toast.error(err?.message || "Connexion impossible");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Vérification auprès de Meta…" : "Vérifier et enregistrer"}
      </PrimaryButton>
    </div>
  );
}

const DOCS = `Base URL: {origin}/api/crm/v1
Authentication: Authorization: Bearer fxc_…   ·   Acting agent: X-CRM-Agent: <id or email>   ·   Idempotency-Key on POST/PATCH
Errors: {"ok":false,"error":{"code","message"}} — Accept-Language: fr for French messages

READ
GET  /me                                   key, role, scopes
GET  /clients?limit&offset&q&online&assigned_to&updated_since
GET  /clients/:id                          profile, accounts (live/demo), balances, KYC, presence
GET  /clients/:id/accounts | positions?status=open | transactions | payments | kyc | activity
GET  /tasks?client_id&status               GET /presence                GET /events?after=<cursor>  (pull feed)
GET  /requests/:id                         outcome of a sensitive action awaiting confirmation

ACTIONS
POST  /clients/:id/notes      {"text"}
POST  /clients/:id/tasks      {"title","description","due_at","priority","assignee"}     PATCH /tasks/:id {"status"}
POST  /clients/:id/messages   {"channel":"email|whatsapp|in_app","subject","body","cta_label","cta_url"}
POST  /clients/:id/calls      {"direction","outcome","duration_seconds","summary","recording_url"}
POST  /clients/:id/assign     {"agent_id","agent_name","agent_email","agent_phone"}
POST  /clients/:id/accounts   {"kind":"real|demo"}             PATCH /clients/:id/account {"tier":"prime|pro|elite","swap_free"}

SENSITIVE ACTIONS (202 + request_id when desk confirmation is required)
POST /kyc/:docId/review       {"decision":"approve|reject","note"}
POST /payments/:id/review     {"action":"credit|approve|pay|reject","note","payout_ref","credited_amount"}
POST /clients/:id/credit      {"amount","account_type":"real|demo","note"}
POST /clients/:id/status      {"status":"active|suspended","reason"}

SIGNED COMMANDS (no API key): POST /webhook/<connection id>
  Headers X-Fintex-Timestamp (unix seconds) and X-Fintex-Signature: sha256=HMAC_SHA256(inbound secret, "<timestamp>.<raw body>")
  Body: {"action":"notes.create","input":{"email":"…","text":"…"}}  or an array of commands

OUTBOUND WEBHOOKS
  Headers: X-Fintex-Event, X-Fintex-Delivery (stable id: de-duplicate on it), X-Fintex-Timestamp,
           X-Fintex-Signature: sha256=HMAC_SHA256(signing secret, "<timestamp>.<raw body>")
  Body: {"id","type","api_version","occurred_at","company","data":{"client":{…}, …}}
  Any 2xx = delivered. Otherwise retried after 30 s, 2 min, 10 min, 1 h, 6 h, 24 h.`;

function Docs() {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return (
    <pre className="overflow-x-auto whitespace-pre-wrap border border-ui-line bg-ui-panel px-4 py-4 font-mono text-[11px] leading-relaxed text-ui-body">
      {DOCS.replace("{origin}", origin)}
    </pre>
  );
}
