import { t, uiLocale } from "@/i18n/core";
import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Sparkles, TrendingDown, TrendingUp, Minus, AlertTriangle } from "lucide-react";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import { INSTRUMENTS, formatPrice } from "@/lib/instruments";
import { aiAnalyze, aiAvailable } from "@/lib/ai-fns";
import { PrimaryButton, SelectField } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/analyste-ia")({
  head: () => ({ meta: [{ title: t("Analyste IA · Fintex Capital") }] }),
  component: AiAnalyst,
});

const TIMEFRAMES = [
  ["M15", "15 minutes"],
  ["H1", "1 heure"],
  ["H4", "4 heures"],
  ["D1", "1 jour"],
];
const BIAS = {
  bullish: { label: "Haussier", icon: TrendingUp, color: "#10B981" },
  bearish: { label: "Baissier", icon: TrendingDown, color: "#EF4444" },
  neutral: { label: "Neutre", icon: Minus, color: "#9CA3AF" },
};
const SIDE = { buy: "Achat", sell: "Vente", wait: "Attendre" };

function AiAnalyst() {
  const [symbol, setSymbol] = useState("EUR/USD");
  const [timeframe, setTimeframe] = useState("H1");
  const [available, setAvailable] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const wanted = params.get("symbol");
    if (wanted && INSTRUMENTS.some((item) => item.symbol === wanted)) setSymbol(wanted);
    aiAvailable()
      .then((value) => setAvailable(value.available))
      .catch(() => setAvailable(false));
  }, []);

  const run = async () => {
    setBusy(true);
    setError("");
    try {
      setResult(await aiAnalyze({ data: { symbol, timeframe } }));
    } catch (err) {
      setError(err?.message || "Analyse impossible");
    } finally {
      setBusy(false);
    }
  };

  const a = result?.analysis;
  const instrument = INSTRUMENTS.find((item) => item.symbol === (result?.symbol ?? symbol));
  const price = (value) => (value == null || !instrument ? "—" : formatPrice(value, instrument.digits));
  const bias = BIAS[a?.bias] ?? BIAS.neutral;
  const BiasIcon = bias.icon;

  return (
    <AppShell>
      <PageHeader
        eyebrow="Analyse"
        title="Analyste IA"
        subtitle="Analyse technique générée par Google Gemini à partir des données de marché réelles de la plateforme : dernières bougies, cotation en direct et indicateurs (moyennes mobiles, RSI, MACD, ATR, plus hauts et plus bas)."
      />

      {available === false && (
        <p className="mb-4 border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-3 py-2 text-[11.5px] text-ui-body">
          L'analyste IA n'est pas encore activé par le desk. Revenez bientôt.
        </p>
      )}

      <Panel title="Nouvelle analyse">
        <div className="flex flex-wrap items-end gap-3">
          <SelectField label="Instrument" value={symbol} onChange={(event) => setSymbol(event.target.value)}>
            {INSTRUMENTS.map((item) => (
              <option key={item.symbol} value={item.symbol}>
                {item.symbol} · {item.name}
              </option>
            ))}
          </SelectField>
          <SelectField label="Unité de temps" value={timeframe} onChange={(event) => setTimeframe(event.target.value)}>
            {TIMEFRAMES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </SelectField>
          <PrimaryButton onClick={run} disabled={busy || available === false}>
            <Sparkles className="mr-1.5 inline h-3.5 w-3.5" />
            {busy ? "Analyse en cours…" : "Analyser"}
          </PrimaryButton>
        </div>
        {error && <p className="mt-3 text-[11.5px] text-[#EF4444]">{error}</p>}
      </Panel>

      {a && (
        <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="space-y-4">
            <Panel
              title={`${result.symbol} · ${result.timeframe}`}
              subtitle={`Données au ${new Date(result.data_as_of).toLocaleString(uiLocale())} · ${result.model}${result.cached ? " · analyse récente réutilisée" : ""}`}
            >
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-2 text-[20px] font-bold" style={{ color: bias.color }}>
                  <BiasIcon className="h-6 w-6" /> {bias.label}
                </span>
                <div className="min-w-[180px] flex-1">
                  <p className="text-[10px] uppercase tracking-[0.14em] text-ui-subtle">Confiance {a.confidence} %</p>
                  <div className="mt-1 h-1.5 bg-ui-raised">
                    <div className="h-1.5" style={{ width: `${a.confidence}%`, backgroundColor: bias.color }} />
                  </div>
                </div>
              </div>
              <p className="mt-3 text-[13px] leading-relaxed text-ui-body">{a.summary}</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {a.trend && (
                  <p className="text-[11.5px] text-ui-muted">
                    <span className="font-semibold text-ui-strong">Tendance · </span>
                    {a.trend}
                  </p>
                )}
                {a.momentum && (
                  <p className="text-[11.5px] text-ui-muted">
                    <span className="font-semibold text-ui-strong">Momentum · </span>
                    {a.momentum}
                  </p>
                )}
              </div>
            </Panel>

            <Panel title="Scénarios">
              <div className="space-y-2.5">
                {(a.scenarios ?? []).map((scenario, index) => (
                  <div key={index} className="border border-ui-line px-3 py-2.5">
                    <p className="flex items-center justify-between text-[12px] font-semibold text-ui-strong">
                      {scenario.name} <span className="text-[#10B981]">{scenario.probability} %</span>
                    </p>
                    <p className="mt-1 text-[11.5px] text-ui-muted">{scenario.trigger}</p>
                    <p className="mt-1 text-[10.5px] text-ui-subtle">
                      Objectif {price(scenario.target)} · invalidation {price(scenario.invalidation)}
                    </p>
                  </div>
                ))}
              </div>
            </Panel>
          </div>

          <div className="space-y-4">
            <Panel title="Idée de trade">
              <p className="text-[16px] font-bold text-ui-strong">{SIDE[a.trade_idea?.side] ?? "—"}</p>
              {a.trade_idea?.side !== "wait" && (
                <div className="mt-2 grid grid-cols-3 gap-2 text-[11px]">
                  <div>
                    <p className="text-ui-subtle">Entrée</p>
                    <p className="font-semibold text-ui-strong">{price(a.trade_idea?.entry)}</p>
                  </div>
                  <div>
                    <p className="text-ui-subtle">Stop-loss</p>
                    <p className="font-semibold text-[#EF4444]">{price(a.trade_idea?.stop_loss)}</p>
                  </div>
                  <div>
                    <p className="text-ui-subtle">Take-profit</p>
                    <p className="font-semibold text-[#10B981]">{price(a.trade_idea?.take_profit)}</p>
                  </div>
                </div>
              )}
              <p className="mt-2 text-[11.5px] leading-relaxed text-ui-muted">{a.trade_idea?.rationale}</p>
              <Link to="/terminal" search={{ symbol: result.symbol }} className="mt-3 inline-block text-[11px] font-bold uppercase tracking-[0.12em] text-[#10B981]">
                Ouvrir dans le terminal →
              </Link>
            </Panel>

            <Panel title="Niveaux clés">
              <p className="text-[11px] text-ui-subtle">Résistances</p>
              <p className="text-[12.5px] font-semibold text-[#EF4444]">{(a.resistance ?? []).map(price).join(" · ") || "—"}</p>
              <p className="mt-2 text-[11px] text-ui-subtle">Supports</p>
              <p className="text-[12.5px] font-semibold text-[#10B981]">{(a.support ?? []).map(price).join(" · ") || "—"}</p>
            </Panel>

            <Panel title="Indicateurs (calculés sur les données réelles)">
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                {[
                  ["Dernier", price(result.indicators.last)],
                  ["SMA 20", price(result.indicators.sma20)],
                  ["SMA 50", price(result.indicators.sma50)],
                  ["RSI 14", result.indicators.rsi14 ?? "—"],
                  ["MACD", result.indicators.macd ?? "—"],
                  ["ATR 14", price(result.indicators.atr14)],
                  ["Plus haut 50", price(result.indicators.high_50)],
                  ["Plus bas 50", price(result.indicators.low_50)],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-2 border-b border-ui-line/60 py-1">
                    <dt className="text-ui-subtle">{label}</dt>
                    <dd className="font-semibold tabular-nums text-ui-strong">{value}</dd>
                  </div>
                ))}
              </dl>
            </Panel>

            <Panel title="Risques">
              <ul className="space-y-1.5">
                {(a.risks ?? []).map((risk, index) => (
                  <li key={index} className="flex gap-1.5 text-[11.5px] text-ui-muted">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F59E0B]" /> {risk}
                  </li>
                ))}
              </ul>
            </Panel>
          </div>
        </div>
      )}

      <p className="mt-4 text-[10.5px] leading-relaxed text-ui-subtle">
        Analyse automatisée fournie à titre d'information, ce n'est pas un conseil en investissement. Les CFD sont des produits à effet de levier
        comportant un risque élevé de perte en capital.
      </p>
    </AppShell>
  );
}
