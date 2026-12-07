import { t } from "@/i18n/core";
import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Check, Loader2, Plus, Save, ShieldAlert, Trash2, X } from "lucide-react";
import { toast } from "@/lib/toast";
import { PrimaryButton } from "@/components/app/ui";
import { ALL_SYMBOLS, BOT_TIMEFRAMES, BOT_TYPES } from "@/lib/automation";
import { formatMoney } from "@/lib/instruments";
import { adminGetAutomation, adminReviewProtection, adminSaveAutomation } from "@/lib/bots-fns";

export const Route = createFileRoute("/_authed/admin/automatisation")({
  head: () => ({ meta: [{ title: t("Bots & protection · Back-office Fintex") }] }),
  component: AutomationPage,
});

const input =
  "tnum w-full border border-[#1F2937] bg-[#0B111C] px-2 py-1 text-[11.5px] text-[#F9FAFB] focus:border-[#C8A96A]/60 focus:outline-none disabled:opacity-60";
const label = "text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[#6B7280]";
const num = (value) => (value === "" || value === null || value === undefined ? 0 : Number(value));
const STATUS = {
  active: "En cours",
  awaiting_review: "À valider",
  approved: "Approuvé",
  refunded: "Remboursé",
  settled: "Terminée",
  rejected: "Refusé",
};

function Field({ title, children, hint }) {
  return (
    <label className="block">
      <span className={label}>{title}</span>
      <div className="mt-1">{children}</div>
      {hint && <span className="mt-0.5 block text-[9.5px] text-[#4B5563]">{hint}</span>}
    </label>
  );
}

function AutomationPage() {
  const { user } = Route.useRouteContext();
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await adminGetAutomation();
      setData(result);
      setForm({
        protection: result.automation.protection,
        bots: { ...result.automation.bots, masters: result.masters.map(({ email, name, description, enabled }) => ({ email, name, description, enabled })) },
      });
    } catch (err) {
      setError(err?.message || "Chargement impossible");
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  if (error || user?.role !== "admin") {
    return (
      <div className="mx-auto mt-10 max-w-[460px] border border-[#1F2937] bg-[#111827] p-6 text-center">
        <ShieldAlert className="mx-auto h-6 w-6 text-[#C8A96A]" />
        <p className="mt-3 text-[12px] text-[#D1D5DB]">{error || "Accès réservé aux administrateurs"}</p>
      </div>
    );
  }
  if (!form) {
    return (
      <div className="grid min-h-[40vh] place-items-center">
        <Loader2 className="h-5 w-5 animate-spin text-[#9CA3AF]" />
      </div>
    );
  }

  const canEdit = data.canEdit;
  const p = form.protection;
  const b = form.bots;
  const setP = (key, value) => setForm((prev) => ({ ...prev, protection: { ...prev.protection, [key]: value } }));
  const setB = (key, value) => setForm((prev) => ({ ...prev, bots: { ...prev.bots, [key]: value } }));
  const setStrategy = (index, key, value) =>
    setB(
      "strategies",
      b.strategies.map((item, i) => (i === index ? { ...item, [key]: value } : item))
    );
  const setMaster = (index, key, value) =>
    setB(
      "masters",
      b.masters.map((item, i) => (i === index ? { ...item, [key]: value } : item))
    );

  const save = async () => {
    setBusy(true);
    try {
      await adminSaveAutomation({
        data: {
          protection: {
            enabled: Boolean(p.enabled),
            min_deposit: num(p.min_deposit),
            max_protected: num(p.max_protected),
            brackets: p.brackets.map((item) => ({ from: num(item.from), pct: num(item.pct) })),
            premium_pct: num(p.premium_pct),
            window_days: Math.round(num(p.window_days)),
            min_lots: num(p.min_lots),
            payout: p.payout,
            review_required: Boolean(p.review_required),
          },
          bots: {
            enabled: Boolean(b.enabled),
            min_deposit: num(b.min_deposit),
            performance_fee_pct: num(b.performance_fee_pct),
            max_risk_pct: num(b.max_risk_pct),
            max_positions: Math.round(num(b.max_positions)),
            max_drawdown_pct: num(b.max_drawdown_pct),
            allowed_symbols: b.allowed_symbols,
            strategies: b.strategies.map((item) => ({
              ...item,
              risk_pct: num(item.risk_pct),
              sl_atr: num(item.sl_atr),
              tp_atr: num(item.tp_atr),
              fast: Math.round(num(item.fast)),
              slow: Math.round(num(item.slow)),
            })),
            masters: b.masters.filter((item) => item.email),
          },
        },
      });
      toast.success("Règles enregistrées");
      await load();
    } catch (err) {
      toast.error(err?.message || "Enregistrement impossible");
    } finally {
      setBusy(false);
    }
  };

  const review = async (id, approve) => {
    try {
      await adminReviewProtection({ data: { id, approve } });
      toast.success(approve ? "Remboursement crédité" : "Remboursement refusé");
      await load();
    } catch (err) {
      toast.error(err?.message || "Action impossible");
    }
  };

  const pending = data.protections.filter((item) => item.status === "awaiting_review");

  return (
    <div className="pb-24">
      <h1 className="font-display text-[22px] font-bold text-[#F9FAFB]">Bots & trades protégés</h1>
      <p className="mt-1 max-w-[760px] text-[11.5px] leading-relaxed text-[#9CA3AF]">
        Règles des bots de trading (stratégies, copy trading, limites, frais) et des trades protégés sur premier dépôt.
        {!canEdit && " Lecture seule : seul un super administrateur peut modifier ces règles."}
      </p>

      {pending.length > 0 && (
        <section className="mt-4 border border-[#C8A96A]/40 bg-[#111827]">
          <p className="border-b border-[#1F2937] px-4 py-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#C8A96A]">
            Remboursements à valider ({pending.length})
          </p>
          {pending.map((item) => (
            <div key={item.id} className="flex flex-wrap items-center gap-3 border-b border-[#1F2937]/60 px-4 py-2.5 text-[11.5px] last:border-0">
              <span className="min-w-[180px] flex-1 text-[#F9FAFB]">{item.email}</span>
              <span className="text-[#9CA3AF]">
                Capital ${formatMoney(item.capital)} · perte ${formatMoney(item.loss ?? 0)} · {item.lots_traded ?? 0} lot(s)
              </span>
              <span className="tnum font-semibold text-[#C8A96A]">
                ${formatMoney(item.refund ?? 0)} ({item.refund_pct} %)
              </span>
              <button type="button" onClick={() => review(item.id, true)} className="inline-flex items-center gap-1 border border-[#10B981]/50 px-2 py-1 text-[10px] font-semibold uppercase text-[#10B981]">
                <Check className="h-3 w-3" /> Créditer
              </button>
              <button type="button" onClick={() => review(item.id, false)} className="inline-flex items-center gap-1 border border-[#EF4444]/40 px-2 py-1 text-[10px] font-semibold uppercase text-[#EF4444]">
                <X className="h-3 w-3" /> Refuser
              </button>
            </div>
          ))}
        </section>
      )}

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <section className="border border-[#1F2937] bg-[#111827] p-4">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9CA3AF]">Trades protégés</p>
            <label className="flex items-center gap-1.5 text-[11px] text-[#D1D5DB]">
              <input type="checkbox" disabled={!canEdit} checked={Boolean(p.enabled)} onChange={(event) => setP("enabled", event.target.checked)} /> Activés
            </label>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Field title="Premier dépôt minimum ($)">
              <input className={input} type="number" disabled={!canEdit} value={p.min_deposit} onChange={(event) => setP("min_deposit", event.target.value)} />
            </Field>
            <Field title="Capital protégé maximum ($)" hint="Au-delà, le dépôt est accepté mais seul ce montant est protégé.">
              <input className={input} type="number" disabled={!canEdit} value={p.max_protected} onChange={(event) => setP("max_protected", event.target.value)} />
            </Field>
            <Field title="Prime (% du capital protégé)">
              <input className={input} type="number" step="0.1" disabled={!canEdit} value={p.premium_pct} onChange={(event) => setP("premium_pct", event.target.value)} />
            </Field>
            <Field title="Durée (jours)">
              <input className={input} type="number" disabled={!canEdit} value={p.window_days} onChange={(event) => setP("window_days", event.target.value)} />
            </Field>
            <Field title="Volume minimum (lots)">
              <input className={input} type="number" step="0.1" disabled={!canEdit} value={p.min_lots} onChange={(event) => setP("min_lots", event.target.value)} />
            </Field>
            <Field title="Versement">
              <select className={input} disabled={!canEdit} value={p.payout} onChange={(event) => setP("payout", event.target.value)}>
                <option value="cash">Retirable</option>
                <option value="bonus">Crédit de trading (bonus)</option>
              </select>
            </Field>
          </div>
          <p className={`${label} mt-3`}>Remboursement selon le premier dépôt</p>
          <div className="mt-1 space-y-1">
            {p.brackets.map((item, index) => (
              <div key={index} className="flex items-center gap-2 text-[11px] text-[#9CA3AF]">
                dès $
                <input
                  className={`${input} max-w-[110px]`}
                  type="number"
                  disabled={!canEdit}
                  value={item.from}
                  onChange={(event) => setP("brackets", p.brackets.map((x, i) => (i === index ? { ...x, from: event.target.value } : x)))}
                />
                →
                <input
                  className={`${input} max-w-[70px]`}
                  type="number"
                  disabled={!canEdit}
                  value={item.pct}
                  onChange={(event) => setP("brackets", p.brackets.map((x, i) => (i === index ? { ...x, pct: event.target.value } : x)))}
                />
                % de la perte
                {canEdit && p.brackets.length > 1 && (
                  <button type="button" onClick={() => setP("brackets", p.brackets.filter((_, i) => i !== index))} className="text-[#6B7280] hover:text-[#EF4444]">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
            {canEdit && (
              <button type="button" onClick={() => setP("brackets", [...p.brackets, { from: 0, pct: 50 }])} className="inline-flex items-center gap-1 text-[10.5px] text-[#C8A96A]">
                <Plus className="h-3 w-3" /> Ajouter un palier
              </button>
            )}
          </div>
          <label className="mt-3 flex items-center gap-1.5 text-[11px] text-[#D1D5DB]">
            <input type="checkbox" disabled={!canEdit} checked={Boolean(p.review_required)} onChange={(event) => setP("review_required", event.target.checked)} />
            Chaque remboursement est validé par le desk avant d'être crédité (recommandé contre les abus multi-comptes)
          </label>
        </section>

        <section className="border border-[#1F2937] bg-[#111827] p-4">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9CA3AF]">Bots de trading</p>
            <label className="flex items-center gap-1.5 text-[11px] text-[#D1D5DB]">
              <input type="checkbox" disabled={!canEdit} checked={Boolean(b.enabled)} onChange={(event) => setB("enabled", event.target.checked)} /> Activés
            </label>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Field title="Dépôt minimum ($)">
              <input className={input} type="number" disabled={!canEdit} value={b.min_deposit} onChange={(event) => setB("min_deposit", event.target.value)} />
            </Field>
            <Field title="Frais de performance (%)">
              <input className={input} type="number" disabled={!canEdit} value={b.performance_fee_pct} onChange={(event) => setB("performance_fee_pct", event.target.value)} />
            </Field>
            <Field title="Risque max par trade (%)">
              <input className={input} type="number" step="0.1" disabled={!canEdit} value={b.max_risk_pct} onChange={(event) => setB("max_risk_pct", event.target.value)} />
            </Field>
            <Field title="Positions max par bot">
              <input className={input} type="number" disabled={!canEdit} value={b.max_positions} onChange={(event) => setB("max_positions", event.target.value)} />
            </Field>
            <Field title="Arrêt automatique (% de perte)">
              <input className={input} type="number" disabled={!canEdit} value={b.max_drawdown_pct} onChange={(event) => setB("max_drawdown_pct", event.target.value)} />
            </Field>
          </div>
          <p className={`${label} mt-3`}>Instruments autorisés aux bots</p>
          <div className="mt-1 flex flex-wrap gap-1">
            {ALL_SYMBOLS.map((symbol) => {
              const on = b.allowed_symbols.includes(symbol);
              return (
                <button
                  key={symbol}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => setB("allowed_symbols", on ? b.allowed_symbols.filter((item) => item !== symbol) : [...b.allowed_symbols, symbol])}
                  className={`border px-1.5 py-0.5 text-[10px] ${on ? "border-[#10B981]/50 text-[#10B981]" : "border-[#1F2937] text-[#6B7280]"}`}
                >
                  {symbol}
                </button>
              );
            })}
          </div>
        </section>
      </div>

      <section className="mt-3 border border-[#1F2937] bg-[#111827] p-4">
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9CA3AF]">Stratégies prêtes</p>
        <div className="mt-2 space-y-3">
          {b.strategies.map((item, index) => (
            <div key={index} className="grid gap-2 border border-[#1F2937] bg-[#0B111C] p-3 md:grid-cols-6">
              <Field title="Identifiant">
                <input className={input} disabled={!canEdit} value={item.id} onChange={(event) => setStrategy(index, "id", event.target.value.toLowerCase())} />
              </Field>
              <Field title="Nom">
                <input className={input} disabled={!canEdit} value={item.name} onChange={(event) => setStrategy(index, "name", event.target.value)} />
              </Field>
              <Field title="Niveau de risque">
                <input className={input} disabled={!canEdit} value={item.risk_level} onChange={(event) => setStrategy(index, "risk_level", event.target.value)} />
              </Field>
              <Field title="Type">
                <select className={input} disabled={!canEdit} value={item.type} onChange={(event) => setStrategy(index, "type", event.target.value)}>
                  {Object.entries(BOT_TYPES).map(([key, text]) => (
                    <option key={key} value={key}>
                      {text}
                    </option>
                  ))}
                </select>
              </Field>
              <Field title="Unité de temps">
                <select className={input} disabled={!canEdit} value={item.timeframe} onChange={(event) => setStrategy(index, "timeframe", event.target.value)}>
                  {BOT_TIMEFRAMES.map((tf) => (
                    <option key={tf} value={tf}>
                      {tf}
                    </option>
                  ))}
                </select>
              </Field>
              <label className="flex items-end gap-1.5 pb-1 text-[11px] text-[#D1D5DB]">
                <input type="checkbox" disabled={!canEdit} checked={item.enabled} onChange={(event) => setStrategy(index, "enabled", event.target.checked)} /> Proposée
                {canEdit && (
                  <button type="button" onClick={() => setB("strategies", b.strategies.filter((_, i) => i !== index))} className="ml-auto text-[#6B7280] hover:text-[#EF4444]">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </label>
              <Field title="Description">
                <input className={input} disabled={!canEdit} value={item.description} onChange={(event) => setStrategy(index, "description", event.target.value)} />
              </Field>
              <Field title="Instruments (séparés par ,)">
                <input
                  className={input}
                  disabled={!canEdit}
                  value={item.symbols.join(", ")}
                  onChange={(event) => setStrategy(index, "symbols", event.target.value.split(",").map((s) => s.trim()).filter(Boolean))}
                />
              </Field>
              <Field title="Risque / trade (%)">
                <input className={input} type="number" step="0.1" disabled={!canEdit} value={item.risk_pct} onChange={(event) => setStrategy(index, "risk_pct", event.target.value)} />
              </Field>
              <Field title="SL / TP (× ATR)">
                <div className="flex gap-1">
                  <input className={input} type="number" step="0.1" disabled={!canEdit} value={item.sl_atr} onChange={(event) => setStrategy(index, "sl_atr", event.target.value)} />
                  <input className={input} type="number" step="0.1" disabled={!canEdit} value={item.tp_atr} onChange={(event) => setStrategy(index, "tp_atr", event.target.value)} />
                </div>
              </Field>
              <Field title="Périodes rapide / lente">
                <div className="flex gap-1">
                  <input className={input} type="number" disabled={!canEdit} value={item.fast} onChange={(event) => setStrategy(index, "fast", event.target.value)} />
                  <input className={input} type="number" disabled={!canEdit} value={item.slow} onChange={(event) => setStrategy(index, "slow", event.target.value)} />
                </div>
              </Field>
            </div>
          ))}
          {canEdit && (
            <button
              type="button"
              onClick={() =>
                setB("strategies", [
                  ...b.strategies,
                  { id: `strategie-${b.strategies.length + 1}`, name: "Nouvelle stratégie", description: "", risk_level: "Modéré", type: "trend", timeframe: "H1", symbols: ["EUR/USD"], risk_pct: 1, sl_atr: 1.5, tp_atr: 2, fast: 20, slow: 50, enabled: false },
                ])
              }
              className="inline-flex items-center gap-1 text-[10.5px] text-[#C8A96A]"
            >
              <Plus className="h-3 w-3" /> Ajouter une stratégie
            </button>
          )}
        </div>
      </section>

      <section className="mt-3 border border-[#1F2937] bg-[#111827] p-4">
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9CA3AF]">Copy trading · traders copiés</p>
        <p className="mt-1 text-[10.5px] text-[#6B7280]">
          Le compte copié doit exister sur Fintex (compte réel d'un trader du desk). Ses positions sont reproduites chez les copieurs, au prorata de leur allocation.
        </p>
        <div className="mt-2 space-y-2">
          {b.masters.map((item, index) => (
            <div key={index} className="grid gap-2 md:grid-cols-[1.2fr_1fr_2fr_auto]">
              <input className={input} placeholder="E-mail du compte" disabled={!canEdit} value={item.email} onChange={(event) => setMaster(index, "email", event.target.value)} />
              <input className={input} placeholder="Nom affiché" disabled={!canEdit} value={item.name} onChange={(event) => setMaster(index, "name", event.target.value)} />
              <input className={input} placeholder="Description" disabled={!canEdit} value={item.description} onChange={(event) => setMaster(index, "description", event.target.value)} />
              <label className="flex items-center gap-1.5 text-[11px] text-[#D1D5DB]">
                <input type="checkbox" disabled={!canEdit} checked={item.enabled} onChange={(event) => setMaster(index, "enabled", event.target.checked)} /> Actif
                {canEdit && (
                  <button type="button" onClick={() => setB("masters", b.masters.filter((_, i) => i !== index))} className="text-[#6B7280] hover:text-[#EF4444]">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </label>
            </div>
          ))}
          {canEdit && (
            <button type="button" onClick={() => setB("masters", [...b.masters, { email: "", name: "", description: "", enabled: true }])} className="inline-flex items-center gap-1 text-[10.5px] text-[#C8A96A]">
              <Plus className="h-3 w-3" /> Ajouter un trader
            </button>
          )}
        </div>
      </section>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <section className="border border-[#1F2937] bg-[#111827]">
          <p className="border-b border-[#1F2937] px-4 py-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9CA3AF]">Bots des clients ({data.bots.length})</p>
          <div className="max-h-[320px] overflow-y-auto">
            {data.bots.map((bot) => (
              <div key={bot.id} className="flex items-center gap-2 border-b border-[#1F2937]/60 px-4 py-2 text-[11px] last:border-0">
                <span className="min-w-0 flex-1 truncate text-[#D1D5DB]">
                  {bot.email} · {bot.name}
                </span>
                <span className="text-[#6B7280]">${formatMoney(bot.allocation, 0)}</span>
                <span className={`tnum ${bot.realized >= 0 ? "text-[#10B981]" : "text-[#EF4444]"}`}>${formatMoney(bot.realized)}</span>
                <span className="text-[#9CA3AF]">{bot.status}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="border border-[#1F2937] bg-[#111827]">
          <p className="border-b border-[#1F2937] px-4 py-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9CA3AF]">Protections ({data.protections.length})</p>
          <div className="max-h-[320px] overflow-y-auto">
            {data.protections.map((item) => (
              <div key={item.id} className="flex items-center gap-2 border-b border-[#1F2937]/60 px-4 py-2 text-[11px] last:border-0">
                <span className="min-w-0 flex-1 truncate text-[#D1D5DB]">{item.email}</span>
                <span className="text-[#6B7280]">
                  ${formatMoney(item.capital, 0)} · {item.refund_pct} %
                </span>
                <span className="text-[#9CA3AF]">{STATUS[item.status] ?? item.status}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {canEdit && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#1F2937] bg-[#0B111C]/95 px-4 py-3 backdrop-blur lg:pl-[240px]">
          <div className="mx-auto flex max-w-[1200px] justify-end">
            <PrimaryButton onClick={save} disabled={busy} className="inline-flex items-center gap-2">
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Enregistrer les règles
            </PrimaryButton>
          </div>
        </div>
      )}
    </div>
  );
}
