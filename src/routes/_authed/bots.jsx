import { t, uiLocale } from "@/i18n/core";
import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Bot, Loader2, Pause, Play, ShieldCheck, Square, Users, Wrench } from "lucide-react";
import { toast } from "@/lib/toast";
import { formatMoney } from "@/lib/instruments";
import { BOT_TIMEFRAMES, BOT_TYPES, protectionOffer } from "@/lib/automation";
import { endProtectionEarly, getAutomationOverview, setBotStatus, startBot } from "@/lib/bots-fns";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import { Badge, GhostButton, PrimaryButton, SelectField, TextField } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/bots")({
  head: () => ({ meta: [{ title: t("Bots & trades protégés · Fintex Capital") }] }),
  component: BotsPage,
});

const STATUS = {
  active: { label: "Actif", tone: "up" },
  paused: { label: "En pause", tone: "warn" },
  stopped: { label: "Arrêté", tone: "neutral" },
};
const PROTECTION_STATUS = {
  active: "En cours",
  awaiting_review: "Remboursement en validation",
  approved: "Remboursement approuvé",
  refunded: "Remboursé",
  settled: "Terminée",
  rejected: "Remboursement refusé",
};
const fmtDate = (value) => (value ? new Date(value).toLocaleDateString(uiLocale(), { day: "2-digit", month: "short", year: "numeric" }) : "—");
const pct = (value) => (value === null || value === undefined ? "—" : `${value > 0 ? "+" : ""}${value} %`);

function BotsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("strategy");
  const [choice, setChoice] = useState(null);

  const load = useCallback(async () => {
    try {
      setData(await getAutomationOverview());
    } catch (err) {
      setError(err?.message || "Chargement impossible");
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  if (!data) {
    return (
      <AppShell>
        <div className="grid min-h-[50vh] place-items-center text-[12px] text-[#9CA3AF]">
          {error || <Loader2 className="h-5 w-5 animate-spin" />}
        </div>
      </AppShell>
    );
  }

  const { rules, records } = data;
  const demo = data.account.account_type === "demo";
  const eligible = demo || data.deposits >= rules.min_deposit;
  const activeProtection = data.protections.find((item) => item.status === "active");
  const lastProtection = data.protections[0];

  return (
    <AppShell>
      <PageHeader
        eyebrow="Trading automatisé"
        title="Bots & trades protégés"
        subtitle="Laissez un bot trader pour vous, copiez un trader du desk ou créez votre propre stratégie. Vous gardez la main : pause ou arrêt à tout moment."
      />

      <p className="mb-3 border border-[#F59E0B]/30 bg-[#F59E0B]/5 px-4 py-2.5 text-[11px] leading-relaxed text-[#FCD34D]">
        Un bot n'élimine pas le risque : il peut perdre de l'argent, et les performances passées ne préjugent pas des
        performances futures. Chaque bot s'arrête seul s'il perd {rules.max_drawdown_pct} % de son allocation. Frais de
        performance : {rules.performance_fee_pct} % des nouveaux gains, rien en cas de perte.
      </p>

      <div className="grid gap-3 lg:grid-cols-[1.3fr_1fr]">
        <Panel title="Mes bots" subtitle={`${data.bots.filter((bot) => bot.status === "active").length} actif(s) · 3 au maximum`}>
          {data.bots.length === 0 ? (
            <p className="py-4 text-center text-[11.5px] text-[#6B7280]">Aucun bot pour l'instant : choisissez-en un ci-dessous.</p>
          ) : (
            <div className="divide-y divide-[#1F2937]">
              {data.bots.map((bot) => (
                <BotRow key={bot.id} bot={bot} onChanged={load} />
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Trades protégés" subtitle="Sur votre premier dépôt">
          {activeProtection ? (
            <ProtectionCard protection={activeProtection} onChanged={load} />
          ) : lastProtection ? (
            <div className="space-y-1.5 text-[11.5px] text-[#D1D5DB]">
              <p>
                <Badge tone="neutral">{PROTECTION_STATUS[lastProtection.status] ?? lastProtection.status}</Badge>
              </p>
              <p>
                Capital protégé ${formatMoney(lastProtection.capital)} · perte ${formatMoney(lastProtection.loss ?? 0)} · remboursement $
                {formatMoney(lastProtection.refund ?? 0)}
              </p>
            </div>
          ) : (
            <ProtectionPitch protection={data.protection} firstDepositDone={data.first_deposit_done} />
          )}
        </Panel>
      </div>

      {!rules.enabled ? (
        <p className="mt-3 border border-[#1F2937] bg-[#111827] px-4 py-4 text-center text-[12px] text-[#9CA3AF]">
          Les bots de trading sont momentanément indisponibles.
        </p>
      ) : !eligible ? (
        <div className="mt-3 border border-[#1F2937] bg-[#111827] px-4 py-5 text-center">
          <p className="text-[12.5px] text-[#F9FAFB]">Les bots sont disponibles à partir de ${formatMoney(rules.min_deposit, 0)} de dépôts.</p>
          <p className="mt-1 text-[11px] text-[#9CA3AF]">Dépôts crédités à ce jour : ${formatMoney(data.deposits)}.</p>
          <Link to="/gestion-fonds" className="mt-3 inline-flex bg-[#10B981] px-4 py-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[#06241A]">
            Déposer des fonds
          </Link>
        </div>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap gap-1">
            {[
              ["strategy", "Stratégies prêtes", Bot],
              ["copy", "Copy trading", Users],
              ["custom", "Mon bot", Wrench],
            ].map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setTab(key);
                  setChoice(key === "custom" ? { kind: "custom" } : null);
                }}
                className={`inline-flex items-center gap-1.5 border px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] ${
                  tab === key ? "border-[#10B981]/50 bg-[#10B981]/10 text-[#10B981]" : "border-[#1F2937] text-[#9CA3AF] hover:text-[#F9FAFB]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>

          {tab === "strategy" && (
            <div className="mt-2 grid gap-3 md:grid-cols-3">
              {rules.strategies.map((strategy) => {
                const record = records.strategies[strategy.id] ?? {};
                return (
                  <div key={strategy.id} className={`border bg-[#111827] p-4 ${choice?.strategy_id === strategy.id ? "border-[#10B981]/60" : "border-[#1F2937]"}`}>
                    <div className="flex items-center justify-between">
                      <p className="font-display text-[15px] font-bold text-[#F9FAFB]">{strategy.name}</p>
                      <Badge tone={strategy.risk_level === "Faible" ? "up" : strategy.risk_level === "Élevé" ? "down" : "warn"}>
                        Risque {strategy.risk_level}
                      </Badge>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-[#9CA3AF]">{strategy.description}</p>
                    <p className="mt-2 text-[10px] text-[#6B7280]">
                      {BOT_TYPES[strategy.type]} · {strategy.timeframe} · {strategy.symbols.join(", ")} · {strategy.risk_pct} % risqué par trade
                    </p>
                    <div className="mt-3 grid grid-cols-3 gap-1 text-center">
                      <Stat label="Trades réels" value={record.trades ?? 0} />
                      <Stat label="Gagnants" value={record.win_rate === null || record.win_rate === undefined ? "—" : `${record.win_rate} %`} />
                      <Stat label="Résultat" value={pct(record.return_pct)} />
                    </div>
                    <GhostButton className="mt-3 w-full" onClick={() => setChoice({ kind: "strategy", strategy_id: strategy.id, name: strategy.name })}>
                      Choisir ce bot
                    </GhostButton>
                  </div>
                );
              })}
            </div>
          )}

          {tab === "copy" && (
            <div className="mt-2 grid gap-3 md:grid-cols-3">
              {rules.masters.length === 0 && (
                <p className="border border-[#1F2937] bg-[#111827] px-4 py-5 text-[11.5px] text-[#9CA3AF] md:col-span-3">
                  Aucun trader à copier pour le moment.
                </p>
              )}
              {rules.masters.map((master) => {
                const record = records.masters[master.id] ?? {};
                return (
                  <div key={master.id} className={`border bg-[#111827] p-4 ${choice?.master_id === master.id ? "border-[#10B981]/60" : "border-[#1F2937]"}`}>
                    <p className="font-display text-[15px] font-bold text-[#F9FAFB]">{master.name}</p>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-[#9CA3AF]">{master.description}</p>
                    <div className="mt-3 grid grid-cols-3 gap-1 text-center">
                      <Stat label="Trades 30 j" value={record.trades_30d ?? 0} />
                      <Stat label="Gagnants" value={record.win_rate === null || record.win_rate === undefined ? "—" : `${record.win_rate} %`} />
                      <Stat label="Résultat 30 j" value={pct(record.return_30d)} />
                    </div>
                    <p className="mt-2 text-[10px] text-[#6B7280]">{record.followers ?? 0} copieur(s)</p>
                    <GhostButton className="mt-3 w-full" onClick={() => setChoice({ kind: "copy", master_id: master.id, name: master.name })}>
                      Copier ce trader
                    </GhostButton>
                  </div>
                );
              })}
            </div>
          )}

          {(choice || tab === "custom") && (
            <StartBotForm
              key={`${tab}-${choice?.strategy_id ?? choice?.master_id ?? "custom"}`}
              choice={tab === "custom" ? { kind: "custom" } : choice}
              rules={rules}
              balance={data.account.balance}
              onStarted={() => {
                setChoice(null);
                load();
              }}
            />
          )}
        </>
      )}
    </AppShell>
  );
}

function Stat({ label, value }) {
  return (
    <div className="border border-[#1F2937] bg-[#0B111C] px-1 py-1.5">
      <p className="tnum text-[12px] font-semibold text-[#F9FAFB]">{value}</p>
      <p className="text-[8.5px] uppercase tracking-[0.1em] text-[#6B7280]">{label}</p>
    </div>
  );
}

function BotRow({ bot, onChanged }) {
  const [busy, setBusy] = useState(false);
  const change = async (status) => {
    setBusy(true);
    try {
      await setBotStatus({ data: { id: bot.id, status } });
      toast.success(status === "stopped" ? "Bot arrêté : ses positions sont clôturées." : status === "paused" ? "Bot en pause" : "Bot relancé");
      await onChanged();
    } catch (err) {
      toast.error(err?.message || "Action impossible");
    } finally {
      setBusy(false);
    }
  };
  const status = STATUS[bot.status] ?? STATUS.stopped;
  return (
    <div className="flex flex-wrap items-center gap-3 py-2.5">
      <div className="min-w-[160px] flex-1">
        <p className="text-[12px] font-semibold text-[#F9FAFB]">{bot.name}</p>
        <p className="text-[10px] text-[#6B7280]">
          Allocation ${formatMoney(bot.allocation, 0)} · depuis le {fmtDate(bot.started_at)} · {bot.trades} trade(s)
        </p>
      </div>
      <p className={`tnum text-[12px] font-semibold ${bot.realized >= 0 ? "text-[#10B981]" : "text-[#EF4444]"}`}>
        {bot.realized >= 0 ? "+" : "−"}${formatMoney(Math.abs(bot.realized))}
      </p>
      <Badge tone={status.tone}>{status.label}</Badge>
      {bot.status !== "stopped" && (
        <div className="flex gap-1">
          {bot.status === "active" ? (
            <button type="button" disabled={busy} onClick={() => change("paused")} title="Pause" className="border border-[#1F2937] p-1.5 text-[#9CA3AF] hover:text-[#F9FAFB]">
              <Pause className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button type="button" disabled={busy} onClick={() => change("active")} title="Relancer" className="border border-[#1F2937] p-1.5 text-[#9CA3AF] hover:text-[#F9FAFB]">
              <Play className="h-3.5 w-3.5" />
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => change("stopped")} title="Arrêter" className="border border-[#1F2937] p-1.5 text-[#9CA3AF] hover:text-[#EF4444]">
            <Square className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

function StartBotForm({ choice, rules, balance, onStarted }) {
  const [allocation, setAllocation] = useState(String(Math.max(rules.min_deposit, Math.min(1000, Math.floor(balance)))));
  const [accept, setAccept] = useState(false);
  const [busy, setBusy] = useState(false);
  const [params, setParams] = useState({
    type: "trend",
    timeframe: "H1",
    symbols: [rules.allowed_symbols[0]],
    risk_pct: Math.min(1, rules.max_risk_pct),
    sl_atr: 1.5,
    tp_atr: 2,
    fast: 20,
    slow: 50,
    hours: null,
    max_trades_day: 5,
  });
  const set = (key) => (event) => setParams((prev) => ({ ...prev, [key]: event.target.type === "number" ? Number(event.target.value) : event.target.value }));
  const toggleSymbol = (symbol) =>
    setParams((prev) => {
      const has = prev.symbols.includes(symbol);
      const next = has ? prev.symbols.filter((item) => item !== symbol) : [...prev.symbols, symbol].slice(0, 5);
      return { ...prev, symbols: next.length ? next : prev.symbols };
    });

  const submit = async () => {
    setBusy(true);
    try {
      await startBot({
        data: {
          kind: choice.kind,
          strategy_id: choice.strategy_id,
          master_id: choice.master_id,
          params: choice.kind === "custom" ? params : undefined,
          allocation: Number(allocation),
          accept_risks: true,
        },
      });
      toast.success("Bot activé : il trade dès le prochain signal.");
      onStarted();
    } catch (err) {
      toast.error(err?.message || "Activation impossible");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel
      className="mt-3"
      title={choice.kind === "custom" ? "Créer mon bot" : `Activer · ${choice.name}`}
      subtitle={`Solde disponible $${formatMoney(balance)}`}
    >
      {choice.kind === "custom" && (
        <div className="mb-3 grid gap-2 md:grid-cols-4">
          <SelectField label="Stratégie" value={params.type} onChange={set("type")}>
            {Object.entries(BOT_TYPES).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </SelectField>
          <SelectField label="Unité de temps" value={params.timeframe} onChange={set("timeframe")}>
            {BOT_TIMEFRAMES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </SelectField>
          <TextField label={`Risque par trade (% · max ${rules.max_risk_pct})`} type="number" step="0.1" min="0.1" max={rules.max_risk_pct} value={params.risk_pct} onChange={set("risk_pct")} />
          <TextField label="Trades max / jour" type="number" min="0" max="50" value={params.max_trades_day} onChange={set("max_trades_day")} />
          <TextField label="Stop-loss (× ATR)" type="number" step="0.1" value={params.sl_atr} onChange={set("sl_atr")} />
          <TextField label="Take-profit (× ATR)" type="number" step="0.1" value={params.tp_atr} onChange={set("tp_atr")} />
          <TextField label="Période rapide" type="number" value={params.fast} onChange={set("fast")} />
          <TextField label="Période lente" type="number" value={params.slow} onChange={set("slow")} />
          <div className="md:col-span-4">
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">Instruments (5 max)</p>
            <div className="mt-1 flex flex-wrap gap-1">
              {rules.allowed_symbols.map((symbol) => (
                <button
                  key={symbol}
                  type="button"
                  onClick={() => toggleSymbol(symbol)}
                  className={`border px-2 py-1 text-[10.5px] ${
                    params.symbols.includes(symbol) ? "border-[#10B981]/60 bg-[#10B981]/10 text-[#10B981]" : "border-[#1F2937] text-[#9CA3AF]"
                  }`}
                >
                  {symbol}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      <div className="grid items-end gap-3 md:grid-cols-[220px_1fr_auto]">
        <TextField label="Allocation (USD)" type="number" min="10" value={allocation} onChange={(event) => setAllocation(event.target.value)} />
        <label className="flex gap-2 text-[10.5px] leading-relaxed text-[#9CA3AF]">
          <input type="checkbox" className="mt-0.5 accent-[#10B981]" checked={accept} onChange={(event) => setAccept(event.target.checked)} />
          J'ai compris que le bot trade automatiquement avec mon argent, qu'il peut perdre, qu'il s'arrête à {rules.max_drawdown_pct} % de perte de son
          allocation et que {rules.performance_fee_pct} % des nouveaux gains sont prélevés.
        </label>
        <PrimaryButton onClick={submit} disabled={busy || !accept || !(Number(allocation) > 0)}>
          {busy ? "…" : "Activer le bot"}
        </PrimaryButton>
      </div>
    </Panel>
  );
}

function ProtectionPitch({ protection, firstDepositDone }) {
  if (!protection?.enabled) return <p className="text-[11.5px] text-[#6B7280]">Offre indisponible pour le moment.</p>;
  if (firstDepositDone) {
    return <p className="text-[11.5px] leading-relaxed text-[#9CA3AF]">La protection s'active uniquement lors du premier dépôt.</p>;
  }
  const best = protectionOffer(protection, protection.max_protected);
  return (
    <div className="space-y-2 text-[11.5px] leading-relaxed text-[#D1D5DB]">
      <p className="flex items-center gap-1.5 font-semibold text-[#F9FAFB]">
        <ShieldCheck className="h-4 w-4 text-[#C8A96A]" /> Jusqu'à {best?.refund_pct ?? 0} % de vos pertes remboursées
      </p>
      <ul className="space-y-1 text-[11px] text-[#9CA3AF]">
        {protection.brackets.map((item) => (
          <li key={item.from}>
            Premier dépôt dès ${formatMoney(item.from, 0)} : {item.pct} % de la perte remboursée
          </li>
        ))}
        <li>
          Capital protégé jusqu'à ${formatMoney(protection.max_protected, 0)} · {protection.window_days} jours
          {protection.premium_pct > 0 ? ` · prime ${protection.premium_pct} %` : ""}
        </li>
      </ul>
      <Link to="/gestion-fonds" className="inline-flex bg-[#C8A96A] px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#1A1407]">
        Activer avec mon premier dépôt
      </Link>
    </div>
  );
}

function ProtectionCard({ protection, onChanged }) {
  const [busy, setBusy] = useState(false);
  const end = async () => {
    setBusy(true);
    try {
      await endProtectionEarly({ data: { id: protection.id } });
      toast.success("Protection clôturée : le remboursement éventuel est calculé.");
      await onChanged();
    } catch (err) {
      toast.error(err?.message || "Action impossible");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2 text-[11.5px] text-[#D1D5DB]">
      <p className="flex items-center gap-1.5 font-semibold text-[#F9FAFB]">
        <ShieldCheck className="h-4 w-4 text-[#10B981]" /> ${formatMoney(protection.capital)} protégés · {protection.refund_pct} % remboursés
      </p>
      <p className="text-[11px] text-[#9CA3AF]">
        Du {fmtDate(protection.started_at)} au {fmtDate(protection.ends_at)}. À la fin de la période, {protection.refund_pct} % de votre perte de
        trading (positions clôturées, commissions et swaps) vous est remboursé, jusqu'à ${formatMoney((protection.capital * protection.refund_pct) / 100)}.
        {Number(protection.min_lots) > 0 && ` Volume minimum : ${protection.min_lots} lot(s).`}
      </p>
      <GhostButton onClick={end} disabled={busy}>
        Clôturer ma protection maintenant
      </GhostButton>
    </div>
  );
}
