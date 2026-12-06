import { useMemo, useState } from "react";
import { formatPrice } from "@/lib/instruments";

const TIMEFRAMES = ["M1", "M5", "M15", "H1", "H4", "D1"];
const TF_FACTOR = { M1: 5, M5: 10, M15: 18, H1: 30, H4: 46, D1: 70 };
const W = 900;
const H = 360;
const TOP = 12;
const CHART_BOTTOM = H - 76;
const VOL_TOP = H - 62;

function mulberry32(seed) {
  let a = seed;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildCandles(instrument, timeframe) {
  const seed =
    [...instrument.symbol].reduce((acc, char) => acc + char.charCodeAt(0), 0) +
    timeframe.charCodeAt(0) * 13 +
    timeframe.length * 31;
  const rand = mulberry32(seed);
  const amplitude = instrument.price * instrument.volatility * TF_FACTOR[timeframe];
  const count = 72;
  let value = instrument.price;
  const raw = [];
  for (let i = 0; i < count; i += 1) {
    const open = value;
    const close = open + (rand() - 0.48) * amplitude;
    const high = Math.max(open, close) + rand() * amplitude * 0.45;
    const low = Math.min(open, close) - rand() * amplitude * 0.45;
    raw.push({ open, high, low, close, volume: 0.35 + rand() * 0.65 });
    value = close;
  }
  const scale = instrument.price / raw[raw.length - 1].close;
  return raw.map((candle) => ({
    open: candle.open * scale,
    high: candle.high * scale,
    low: candle.low * scale,
    close: candle.close * scale,
    volume: candle.volume,
  }));
}

export default function PriceChart({ instrument, price, height = "clamp(240px, 42vh, 380px)" }) {
  const [timeframe, setTimeframe] = useState("H1");
  const [hover, setHover] = useState(null);
  const candles = useMemo(() => buildCandles(instrument, timeframe), [instrument, timeframe]);

  const live = useMemo(() => {
    const next = candles.map((candle) => ({ ...candle }));
    const last = next[next.length - 1];
    last.close = price;
    last.high = Math.max(last.high, price);
    last.low = Math.min(last.low, price);
    return next;
  }, [candles, price]);

  const max = Math.max(...live.map((candle) => candle.high));
  const min = Math.min(...live.map((candle) => candle.low));
  const span = max - min || 1;
  const slot = W / live.length;
  const bodyW = Math.max(slot * 0.58, 1.6);
  const yOf = (value) => CHART_BOTTOM - ((value - min) / span) * (CHART_BOTTOM - TOP);
  const positive = instrument.change >= 0;
  const gridLines = [0, 1, 2, 3, 4];
  const maxVolume = Math.max(...live.map((candle) => candle.volume)) || 1;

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
    <div className="border border-[#1F2937] bg-[#111827]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1F2937] px-4 py-3">
        <div>
          <div className="flex items-baseline gap-2">
            <p className="font-display text-[17px] font-bold text-[#F9FAFB]">{instrument.symbol}</p>
            <p className="text-[11px] text-[#6B7280]">{instrument.name}</p>
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <p className="tnum text-[22px] font-semibold leading-none text-[#F9FAFB]">
              {formatPrice(price, instrument.digits)}
            </p>
            <p className={`tnum text-[11.5px] font-semibold ${positive ? "text-[#10B981]" : "text-[#EF4444]"}`}>
              {positive ? "+" : "−"}
              {Math.abs(instrument.change).toFixed(2)}%
            </p>
            <span className="text-[9.5px] uppercase tracking-[0.12em] text-[#6B7280]">bid/ask live</span>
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
                  ? "bg-[#F9FAFB] text-[#090D16]"
                  : "border border-[#1F2937] text-[#9CA3AF] hover:text-[#F9FAFB]"
              }`}
            >
              {tf}
            </button>
          ))}
        </div>
      </div>

      <div className="relative flex">
        <div className="relative min-w-0 flex-1">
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
              return <line key={line} x1="0" y1={y} x2={W} y2={y} stroke="#1F2937" strokeWidth="1" />;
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
                <circle cx={hover * slot + slot / 2} cy={yOf(hovered.close)} r="3" fill="#F9FAFB" />
              </g>
            )}
          </svg>

          <span
            className={`tnum absolute right-0 -translate-y-1/2 px-1.5 py-0.5 text-[10px] font-semibold text-[#090D16] ${
              positive ? "bg-[#10B981]" : "bg-[#EF4444]"
            }`}
            style={{ top: `${(yOf(price) / H) * 100}%` }}
          >
            {formatPrice(price, instrument.digits)}
          </span>

          {hovered && (
            <div
              className="pointer-events-none absolute z-10 min-w-[150px] border border-[#374151] bg-[#0B111C]/95 px-2.5 py-2 text-[10px] shadow-xl"
              style={{
                left: `${Math.min(Math.max(((hover + 0.5) / live.length) * 100, 12), 74)}%`,
                top: `${Math.max((yOf(hovered.close) / H) * 100 - 34, 2)}%`,
              }}
            >
              <p className="mb-1 text-[9px] uppercase tracking-[0.14em] text-[#6B7280]">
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
                    <span className="text-[#6B7280]">{label}</span>
                    <span className="tnum text-[#F9FAFB]">{formatPrice(value, instrument.digits)}</span>
                  </p>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center gap-3 border-t border-[#1F2937] px-2 py-1">
            <span className="flex items-center gap-1 text-[9px] uppercase tracking-[0.12em] text-[#6B7280]">
              <span className="h-[2px] w-4 bg-[#60A5FA]" /> MA 20
            </span>
            <span className="flex items-center gap-1 text-[9px] uppercase tracking-[0.12em] text-[#6B7280]">
              <span className="h-2 w-2 bg-[#4B5563]" /> Volume
            </span>
            <span className="ml-auto text-[9px] uppercase tracking-[0.12em] text-[#4B5563]">
              Survolez le graphique pour le détail
            </span>
          </div>
        </div>

        <div className="relative w-[68px] shrink-0 border-l border-[#1F2937]">
          {gridLines.map((line) => {
            const value = max - (line * span) / 4;
            return (
              <span
                key={line}
                className="tnum absolute left-1.5 -translate-y-1/2 text-[9.5px] text-[#6B7280]"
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