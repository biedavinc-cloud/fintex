import { t } from "@/i18n/core";
import { uiLocale } from "@/i18n/core";
import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "@/lib/toast";
import { Activity, ExternalLink, KeyRound, Loader2, Lock, RefreshCw, ShieldAlert, Trash2 } from "lucide-react";
import { PrimaryButton, SelectField, TextField } from "@/components/app/ui";
import { PSP_VAULTS } from "@/lib/psp-catalog";
import { clearVault, getMarketFeed, getVaults, refreshMarketFeed, saveVault, testVault } from "@/lib/psp-vault-fns";

export const Route = createFileRoute("/_authed/admin/psp")({
  head: () => ({ meta: [{ title: t("Coffres-forts PSP · Back-office Fintex") }] }),
  component: VaultsPage,
});

const formatDate = (value) =>
  value ? new Date(value).toLocaleString(uiLocale(), { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Dubai" }) : "";

function VaultsPage() {
  const { user } = Route.useRouteContext();
  const [state, setState] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setState(await getVaults());
      setError("");
    } catch (err) {
      setError(err?.message || "Chargement impossible");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (user?.staff_role !== "super_admin" || error) {
    return (
      <div className="mx-auto mt-10 max-w-[460px] border border-ui-line bg-ui-panel p-6 text-center">
        <ShieldAlert className="mx-auto h-6 w-6 text-[#C8A96A]" />
        <h1 className="mt-3 font-display text-[18px] font-bold text-ui-strong">Accès réservé</h1>
        <p className="mt-1.5 text-[11.5px] text-ui-muted">
          {error || "Les coffres-forts PSP sont réservés aux super administrateurs."}
        </p>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="grid place-items-center py-20">
        <Loader2 className="h-5 w-5 animate-spin text-[#10B981]" />
      </div>
    );
  }

  return (
    <div>
      <p className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#C8A96A]">Super admin</p>
      <h1 className="mt-1 font-display text-[22px] font-bold text-ui-strong">Coffres-forts PSP & flux de marché</h1>
      <p className="mt-1 max-w-[700px] text-[11px] leading-relaxed text-ui-muted">
        Identifiants d'API des prestataires de paiement, chiffrés AES-256-GCM avant d'être stockés. Une fois enregistré,
        un secret n'est plus jamais affiché : seuls ses 4 derniers caractères restent visibles. Laissez un champ vide
        pour conserver la valeur actuelle. Chaque modification est journalisée.
      </p>
      {!state.ready && (
        <p className="mt-3 border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-[11px] text-[#B91C1C] dark:text-[#FCA5A5]">
          Le secret <code>VAULT_KEY</code> n'est pas défini sur le Worker : l'enregistrement est désactivé.
        </p>
      )}
      <MarketFeedPanel />
      <div className="mt-4 grid gap-3 xl:grid-cols-2">
        {PSP_VAULTS.map((vault) => (
          <VaultCard
            key={vault.id}
            vault={vault}
            entries={state.entries.filter((entry) => entry.provider === vault.id)}
            disabled={!state.ready}
            onChange={load}
          />
        ))}
      </div>
    </div>
  );
}

const SOURCE_LABEL = { oanda: "OANDA · temps réel (FX, métaux, indices, énergies)", metals: "Métaux · gold-api.com (sans clé, temps réel)", yahoo: "USD/JPY, NZD/USD, USD/ZAR, USD/MXN · Yahoo Finance (sans clé)", synthetic: "Paires croisées · calculées depuis les majeures (temps réel)", stocks: "Actions US · Yahoo Finance (temps réel en séance de New York)", delayed: "Indices & énergies · Yahoo Finance (différé ~10 min, non négociable)", fx: "Forex majeur · Kraken (sans clé)", crypto: "Crypto · Binance / Kraken (sans clé)", binance: "Binance · crypto (sans clé)", twelvedata: "Twelve Data · FX, métaux, indices, énergies" };

function MarketFeedPanel() {
  const [feed, setFeed] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getMarketFeed()
      .then(setFeed)
      .catch(() => {});
  }, []);

  const refresh = async () => {
    setBusy(true);
    try {
      setFeed(await refreshMarketFeed());
      toast.success("Flux de marché rafraîchi");
    } catch (error) {
      toast.error(error?.message || "Rafraîchissement impossible");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-4 border border-ui-line bg-ui-panel px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ui-strong">
          <Activity className="h-3.5 w-3.5 text-[#10B981]" /> Flux de marché CFD
        </p>
        <button
          type="button"
          onClick={refresh}
          disabled={busy}
          className="inline-flex items-center gap-1.5 border border-ui-line px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-ui-muted hover:text-ui-strong disabled:opacity-40"
        >
          <RefreshCw className={`h-3 w-3 ${busy ? "animate-spin" : ""}`} /> Rafraîchir
        </button>
      </div>
      {!feed ? (
        <p className="mt-2 text-[11px] text-ui-subtle">Chargement…</p>
      ) : (
        <div className="mt-2 space-y-1.5">
          {!feed.multiAssetConfigured && (
            <p className="border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-3 py-2 text-[11px] text-[#B45309] dark:text-[#FCD34D]">
              Crypto, Forex majeur, USD/JPY et métaux sont en direct gratuitement. Les indices et l'énergie sont
              affichés en différé (~10 min) et ne sont pas négociables : renseignez le coffre « OANDA » (compte démo
              gratuit) ou un plan Twelve Data payant pour les passer en temps réel.
            </p>
          )}
          {feed.sources.map((source) => (
            <div key={source.source} className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="flex items-center gap-1.5 text-ui-body">
                <span className={`h-1.5 w-1.5 rounded-full ${source.last_error ? "bg-[#EF4444]" : "bg-[#10B981]"}`} />
                {SOURCE_LABEL[source.source] ?? source.source}
              </span>
              <span className="text-ui-subtle">
                {source.instruments} instrument(s) · dernière cotation{" "}
                {source.last_quote ? formatDate(source.last_quote) : "—"}
                {source.last_error ? ` · erreur : ${source.last_error}` : ""}
              </span>
            </div>
          ))}
          {feed.multiAssetConfigured && !feed.oanda && (
            <div className="space-y-1 text-[10px] text-ui-subtle">
              <p>
                Twelve Data : {feed.batch} symbole(s) toutes les {feed.refreshSeconds} s · chaque cotation est actualisée
                au moins toutes les {Math.round(feed.cycleSeconds / 60) || 1} min.
                {feed.plan?.category && ` Plan ${feed.plan.category} : ${feed.plan.minute ?? "∞"} crédits/min, ${feed.plan.daily ?? "∞"} crédits/jour.`}
              </p>
              {feed.refreshSeconds > feed.requestedSeconds && (
                <p className="text-[#B45309] dark:text-[#FCD34D]">
                  Fréquence réduite automatiquement pour rester dans les limites du plan. Pour des cotations en continu
                  (et un usage commercial), passez au plan Grow ou supérieur.
                </p>
              )}
              {feed.unavailable?.length > 0 && (
                <p className="text-[#B45309] dark:text-[#FCD34D]">Non inclus dans le plan actuel : {feed.unavailable.join(", ")}.</p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function VaultCard({ vault, entries, disabled, onChange }) {
  const [values, setValues] = useState({});
  const [busy, setBusy] = useState(null);
  const byField = Object.fromEntries(entries.map((entry) => [entry.field, entry]));
  const configured = vault.fields.filter((field) => field.required).every((field) => byField[field.key]);
  const last = entries.reduce((acc, entry) => (!acc || entry.updated_at > acc.updated_at ? entry : acc), null);

  const save = async () => {
    const payload = Object.fromEntries(Object.entries(values).filter(([, value]) => String(value).trim()));
    if (!Object.keys(payload).length) {
      toast.error("Aucune nouvelle valeur à enregistrer");
      return;
    }
    setBusy("save");
    try {
      const result = await saveVault({ data: { provider: vault.id, values: payload } });
      toast.success(`${result.saved.length} champ(s) enregistré(s) dans le coffre ${vault.label}`);
      setValues({});
      await onChange();
    } catch (error) {
      toast.error(error?.message || "Enregistrement impossible");
    } finally {
      setBusy(null);
    }
  };

  const test = async () => {
    setBusy("test");
    try {
      const result = await testVault({ data: { provider: vault.id } });
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
    } catch (error) {
      toast.error(error?.message || "Test impossible");
    } finally {
      setBusy(null);
    }
  };

  const clear = async (field) => {
    if (!window.confirm(`Effacer « ${field.label} » du coffre ${vault.label} ?`)) return;
    setBusy(`clear:${field.key}`);
    try {
      await clearVault({ data: { provider: vault.id, field: field.key } });
      toast.success("Valeur effacée");
      await onChange();
    } catch (error) {
      toast.error(error?.message || "Suppression impossible");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="border border-ui-line bg-ui-panel px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ui-strong">
            <KeyRound className="h-3.5 w-3.5 text-[#C8A96A]" /> {vault.label}
          </p>
          <a href={vault.docs} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-ui-subtle hover:text-ui-muted">
            Documentation officielle <ExternalLink className="h-2.5 w-2.5" />
          </a>
        </div>
        <span
          className={`shrink-0 border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] ${
            configured ? "border-[#10B981]/40 text-[#10B981]" : "border-ui-subtle/40 text-ui-muted"
          }`}
        >
          {configured ? "Configuré" : "Incomplet"}
        </span>
      </div>

      <div className="mt-3 space-y-2">
        {vault.fields.map((field) => {
          const entry = byField[field.key];
          const current = entry ? `Actuel : ${entry.hint}` : "Non renseigné";
          return (
            <div key={field.key} className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                {field.type === "select" ? (
                  <SelectField
                    label={`${t(field.label)}${field.required ? " *" : ""}`}
                    value={values[field.key] ?? ""}
                    onChange={(event) => setValues((prev) => ({ ...prev, [field.key]: event.target.value }))}
                    hint={current}
                    disabled={disabled}
                  >
                    <option value="">— conserver —</option>
                    {field.options.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </SelectField>
                ) : (
                  <TextField
                    label={`${t(field.label)}${field.required ? " *" : ""}`}
                    type={field.secret ? "password" : "text"}
                    autoComplete="off"
                    spellCheck={false}
                    value={values[field.key] ?? ""}
                    onChange={(event) => setValues((prev) => ({ ...prev, [field.key]: event.target.value }))}
                    placeholder={entry ? "•••• laisser vide pour conserver" : field.placeholder ?? ""}
                    hint={field.hint ? `${current} · ${field.hint}` : current}
                    disabled={disabled}
                    maxLength={field.max ?? 500}
                  />
                )}
              </div>
              {entry && (
                <button
                  type="button"
                  title="Effacer"
                  onClick={() => clear(field)}
                  disabled={busy !== null}
                  className="mb-5 border border-ui-line p-1.5 text-ui-subtle hover:text-[#EF4444]"
                >
                  {busy === `clear:${field.key}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-ui-line pt-3">
        <PrimaryButton onClick={save} disabled={disabled || busy !== null}>
          {busy === "save" ? "Chiffrement…" : (
            <span className="inline-flex items-center gap-1.5">
              <Lock className="h-3 w-3" /> Enregistrer
            </span>
          )}
        </PrimaryButton>
        <button
          type="button"
          onClick={test}
          disabled={disabled || busy !== null || !configured}
          className="border border-ui-line px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-ui-muted hover:text-ui-strong disabled:opacity-40"
        >
          {busy === "test" ? "Test…" : "Tester la connexion"}
        </button>
        {last && (
          <span className="text-[10px] text-ui-subtle">
            Modifié le {formatDate(last.updated_at)} par {last.updated_by}
          </span>
        )}
      </div>
    </section>
  );
}
