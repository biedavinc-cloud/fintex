import { useMemo, useState } from "react";
import { useUiColors } from "@/lib/ui-colors";
import { useQuery } from "@tanstack/react-query";
import { useMarketQuotes } from "@/hooks/useLivePrices";
import { formatChange, formatPrice } from "@/lib/instruments";

const TIMEFRAMES = ["M1", "M5", "M15", "H1", "H4", "D1"];
const W = 900;
const H = 360;
const TOP = 12;
const CHART_BOTTOM = H - 76;
const VOL_TOP = H - 62;

// Real OHLC candles from the market feed (/api/candles), refreshed every 30 s; the last candle follows the
// live price between refreshes.
async function fetchCandles(symbol, timeframe) {
  const response = await fetch(`/api/candles?symbol=${encodeURIComponent(symbol)}&tf=${timeframe}`);
  if (!response.ok) return [];
  const body = await response.json();
  return (body.candles ?? []).map((c) => ({ open: c.o, high: c.h, low: c.l, close: c.c, volume: c.v || 0, time: c.t }));
}

export default function PriceChart({ instrument, price, height = "clamp(240px, 42vh, 380px)" }) {
  const ui = useUiColors();
  const [timeframe, setTimeframe] = useState("H1");
  const [hover, setHover] = useState(null);
  const { quotes } = useMarketQuotes();
  const quote = quotes[instrument.symbol];
  const { data: candles = [], isPending } = useQuery({
    queryKey: ["market", "candles", instrument.symbol, timeframe],
    queryFn: () => fetchCandles(instrument.symbol, timeframe),
    refetchInterval: 30_000,
    staleTime: 15_000,
  });

  const live = useMemo(() => {
    if (!candles.length) return [];
    const next = candles.map((candle) => ({ ...candle }));
    const last = next[next.length - 1];
    if (price && quote?.market_open) {
      last.close = price;
      last.high = Math.max(last.high, price);
      last.low = Math.min(last.low, price);
    }
    return next;
  }, [candles, price, quote?.market_open]);

  const max = live.length ? Math.max(...live.map((candle) => candle.high), price || -Infinity) : (price || 1) * 1.001;
  const min = live.length ? Math.min(...live.map((candle) => candle.low), price || Infinity) : (price || 1) * 0.999;
  const span = max - min || 1;
  const slot = W / Math.max(live.length, 1);
  // The live-price marker only exists with a quote and history to place it against.
  const showPrice = live.length > 0 && Number.isFinite(Number(price)) && price > 0;
  const bodyW = Math.max(slot * 0.58, 1.6);
  const yOf = (value) => CHART_BOTTOM - ((value - min) / span) * (CHART_BOTTOM - TOP);
  const change = quote?.change_pct ?? 0;
  const positive = change >= 0;
  const gridLines = [0, 1, 2, 3, 4];
  const maxVolume = Math.max(0, ...live.map((candle) => candle.volume)) || 1;

  const movingAverage = useMemo(() => {
    const period = 20;
    return live.map((_, index) => {
      if (index < period - 1) return null;
      const slice = live.slice(index - period + 1, index + 1);
      return slice.reduce((sum, candle) => sum + candle.close, 0) / period;
    });
  }, [live]);

  const maPath = movingAverage
    .map((value, index) => (value == null ? null : `${index === 0 || movingAverage[index - 1] == null ? "M" : "L"}${(index * slot + slot / 2).toFixed(2)},${yOf(value).toFixed(2)}`))
    .filter(Boolean)
    .join(" ");

  const hovered = hover != null ? live[hover] : null;

  const handleMove = (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - rect.left) / rect.width;
    const index = Math.min(live.length - 1, Math.max(0, Math.floor(ratio * live.length)));
    setHover(index);
  };

  return (
    <div className="border border-ui-line bg-ui-panel">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ui-line px-4 py-3">
        <div>
          <div className="flex items-baseline gap-2">
            <p className="font-display text-[17px] font-bold text-ui-strong">{instrument.symbol}</p>
            <p className="text-[11px] text-ui-subtle">{instrument.name}</p>
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <p className="tnum text-[22px] font-semibold leading-none text-ui-strong">
              {formatPrice(price, instrument.digits)}
            </p>
            <p className={`tnum text-[11.5px] font-semibold ${positive ? "text-[#10B981]" : "text-[#EF4444]"}`}>
              {formatChange(quote ? change : null)}
            </p>
            {quote ? (
              quote.market_open ? (
                <span className="inline-flex items-center gap-1 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[#10B981]">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#10B981]" /> Live
                </span>
              ) : (
                <span className="text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[#F59E0B]">Marché fermé</span>
              )
            ) : (
              <span className="text-[9.5px] uppercase tracking-[0.12em] text-ui-subtle">Cotation en attente</span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => {
                setTimeframe(tf);
                setHover(null);
              }}
              className={`px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                timeframe === tf
                  ? "bg-ui-strong text-ui-bg"
                  : "border border-ui-line text-ui-muted hover:text-ui-strong"
              }`}
            >
              {tf}
            </button>
          ))}
        </div>
      </div>

      <div className="relative flex overflow-hidden">
        <div className="relative min-w-0 flex-1">
          {!live.length && (
            <div className="absolute inset-0 z-10 grid place-items-center text-[11px] text-ui-subtle">
              {isPending ? "Chargement de l'historique…" : "Historique indisponible pour le moment"}
            </div>
          )}
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="block w-full"
            style={{ height }}
            preserveAspectRatio="none"
            onMouseMove={handleMove}
            onMouseLeave={() => setHover(null)}
          >
            {gridLines.map((line) => {
              const y = TOP + (line * (CHART_BOTTOM - TOP)) / 4;
              return <line key={line} x1="0" y1={y} x2={W} y2={y} stroke={ui.line} strokeWidth="1" />;
            })}

            {live.map((candle, index) => {
              const up = candle.close >= candle.open;
              const color = up ? "#10B981" : "#EF4444";
              const x = index * slot + slot / 2;
              const top = yOf(Math.max(candle.open, candle.close));
              const bottom = yOf(Math.min(candle.open, candle.close));
              const volHeight = (candle.volume / maxVolume) * (H - 10 - VOL_TOP);
              return (
                <g key={index} opacity={hover == null || hover === index ? 1 : 0.72}>
                  <line x1={x} y1={yOf(candle.high)} x2={x} y2={yOf(candle.low)} stroke={color} strokeWidth="1" />
                  <rect x={x - bodyW / 2} y={top} width={bodyW} height={Math.max(bottom - top, 1)} fill={color} />
                  <rect x={x - bodyW / 2} y={H - 10 - volHeight} width={bodyW} height={volHeight} fill={color} opacity="0.32" />
                </g>
              );
            })}

            {maPath && (
              <path d={maPath} fill="none" stroke="#60A5FA" strokeWidth="1.2" opacity="0.85" strokeLinejoin="round" />
            )}

            {showPrice && (
              <line
                x1="0"
                y1={yOf(price)}
                x2={W}
                y2={yOf(price)}
                stroke={positive ? "#10B981" : "#EF4444"}
                strokeWidth="1"
                strokeDasharray="4 4"
                opacity="0.75"
              />
            )}

            {hovered && (
              <g>
                <line
                  x1={hover * slot + slot / 2}
                  y1={TOP}
                  x2={hover * slot + slot / 2}
                  y2={H - 10}
                  stroke="#4B5563"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <line
                  x1="0"
                  y1={yOf(hovered.close)}
                  x2={W}
                  y2={yOf(hovered.close)}
                  stroke="#4B5563"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <circle cx={hover * slot + slot / 2} cy={yOf(hovered.close)} r="3" fill={ui.strong} />
              </g>
            )}
          </svg>

          {showPrice && (
            <span
              className={`tnum absolute right-0 -translate-y-1/2 px-1.5 py-0.5 text-[10px] font-semibold text-ui-bg ${
                positive ? "bg-[#10B981]" : "bg-[#EF4444]"
              }`}
              style={{ top: `${Math.min(100, Math.max(0, (yOf(price) / H) * 100))}%` }}
            >
              {formatPrice(price, instrument.digits)}
            </span>
          )}

          {hovered && (
            <div
              className="pointer-events-none absolute z-10 min-w-[150px] border border-ui-line2 bg-ui-inset/95 px-2.5 py-2 text-[10px] shadow-xl"
              style={{
                left: `${Math.min(Math.max(((hover + 0.5) / live.length) * 100, 12), 74)}%`,
                top: `${Math.max((yOf(hovered.close) / H) * 100 - 34, 2)}%`,
              }}
            >
              <p className="mb-1 text-[9px] uppercase tracking-[0.14em] text-ui-subtle">
                {instrument.symbol} · {timeframe}
              </p>
              <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
                {[
                  ["O", hovered.open],
                  ["H", hovered.high],
                  ["L", hovered.low],
                  ["C", hovered.close],
                ].map(([label, value]) => (
                  <p key={label} className="flex justify-between gap-2">
                    <span className="text-ui-subtle">{label}</span>
                    <span className="tnum text-ui-strong">{formatPrice(value, instrument.digits)}</span>
                  </p>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center gap-3 border-t border-ui-line px-2 py-1">
            <span className="flex items-center gap-1 text-[9px] uppercase tracking-[0.12em] text-ui-subtle">
              <span className="h-[2px] w-4 bg-[#60A5FA]" /> MA 20
            </span>
            <span className="flex items-center gap-1 text-[9px] uppercase tracking-[0.12em] text-ui-subtle">
              <span className="h-2 w-2 bg-ui-faint" /> Volume
            </span>
            <span className="ml-auto text-[9px] uppercase tracking-[0.12em] text-ui-faint">
              Survolez le graphique pour le détail
            </span>
          </div>
        </div>

        <div className="relative w-[68px] shrink-0 border-l border-ui-line">
          {gridLines.map((line) => {
            const value = max - (line * span) / 4;
            return (
              <span
                key={line}
                className="tnum absolute left-1.5 -translate-y-1/2 text-[9.5px] text-ui-subtle"
                style={{ top: `${((TOP + (line * (CHART_BOTTOM - TOP)) / 4) / H) * 100}%` }}
              >
                {formatPrice(value, instrument.digits)}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}