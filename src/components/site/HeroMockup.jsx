import { useMemo } from "react";
import { motion } from "framer-motion";

const W = 360;
const H = 158;
const TOP = 10;
const BOTTOM = 120;

function buildCandles() {
  let seed = 11;
  let value = 100;
  const rand = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  return Array.from({ length: 40 }, () => {
    const open = value;
    const close = open + (rand() - 0.43) * 7.5;
    const high = Math.max(open, close) + rand() * 2.8;
    const low = Math.min(open, close) - rand() * 2.8;
    value = close;
    return { open, high, low, close };
  });
}

const CANDLES = buildCandles();

const WATCH = [
  ["EUR/USD", "1.0854", "+0.32%", true],
  ["GBP/USD", "1.2718", "−0.14%", false],
  ["USD/JPY", "151.42", "+0.21%", true],
  ["XAU/USD", "2 418.6", "+0.88%", true],
  ["US30", "38 942", "−0.26%", false],
];

const ROWS = [
  ["EUR/USD", "BUY", "0.50", "+142.80"],
  ["XAU/USD", "SELL", "0.10", "+318.40"],
  ["US30", "BUY", "1.00", "−96.20"],
];

const AXIS = ["1.0870", "1.0862", "1.0854", "1.0846"];

export default function HeroMockup({ bid, ask, digits = 2, symbol = "XAU/USD" }) {
  const gold = symbol === "XAU/USD";
  const fmt = (value) => (Number.isFinite(Number(value)) ? Number(value).toFixed(digits) : "—");
  const chart = useMemo(() => {
    const max = Math.max(...CANDLES.map((c) => c.high));
    const min = Math.min(...CANDLES.map((c) => c.low));
    const span = max - min || 1;
    const slot = W / CANDLES.length;
    const y = (value) => BOTTOM - ((value - min) / span) * (BOTTOM - TOP);
    return { slot, y, body: Math.max(slot * 0.56, 1.6) };
  }, []);

  const last = CANDLES[CANDLES.length - 1];
  const spread = Math.max(Number(ask) - Number(bid), 0) || 0;

  // Decorative miniature of the terminal: hidden from screen readers (the real terminal is one click away).
  return (
    <div aria-hidden="true" className="dark relative mx-auto w-full max-w-[660px] select-none">
      <div className="pointer-events-none absolute -inset-8 rounded-[56px] bg-[radial-gradient(closest-side,rgba(56,120,255,0.30),transparent_76%)] blur-2xl" />
      <div className="pointer-events-none absolute bottom-0 left-1/2 h-10 w-[80%] -translate-x-1/2 rounded-[100%] bg-black/60 blur-2xl" />

      <div className="relative" style={{ perspective: "1600px" }}>
        <div
          className="relative rounded-[18px] border border-white/10 bg-gradient-to-b from-[#151C26] to-[#0A0F16] p-[7px] shadow-[0_70px_140px_-50px_rgba(0,0,0,0.95),0_0_0_1px_rgba(140,180,255,0.10),0_0_80px_-20px_rgba(70,130,255,0.5)]"
          style={{ transform: "rotate(-7deg) rotateX(7deg) rotateY(-15deg)", transformStyle: "preserve-3d" }}
        >
          <div className="relative aspect-[16/9.6] overflow-hidden rounded-[12px] border border-white/[0.06] bg-[#0B1017]">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(130%_90%_at_15%_0%,rgba(70,130,255,0.18),transparent_58%)]" />

            {/* window bar */}
            <div className="relative flex h-[15px] items-center gap-1.5 border-b border-white/[0.06] bg-[#0E141D] px-2">
              <span className="flex items-center gap-[3px]">
                <span className="h-[3px] w-[3px] rounded-full bg-[#FF5F57]/70" />
                <span className="h-[3px] w-[3px] rounded-full bg-[#FEBC2E]/70" />
                <span className="h-[3px] w-[3px] rounded-full bg-[#28C840]/70" />
              </span>
              <span className="ml-1 h-[6px] w-[6px] rounded-[2px] bg-[#E5484D]" />
              <span className="text-[4px] font-bold tracking-[0.18em] text-white/50">FINTEX TERMINAL</span>
              <span className="ml-1.5 flex items-center gap-[2px]">
                {["INDICES", "FOREX", "CRYPTO", "METALS"].map((tab, index) => (
                  <span
                    key={tab}
                    className={`rounded-[1.5px] px-1 py-[1px] text-[3.2px] font-semibold tracking-[0.1em] ${
                      index === 1 ? "bg-[#C1121F] text-white" : "text-white/30"
                    }`}
                  >
                    {tab}
                  </span>
                ))}
              </span>
              <span className="ml-auto flex items-center gap-1">
                <span className="rounded-[1.5px] bg-[#26A69A]/20 px-1 py-[1px] text-[3px] font-bold text-[#4ADE80]">LIVE</span>
                <span className="tnum text-[3.4px] text-white/40">USD</span>
              </span>
            </div>

            <div className="relative flex h-[calc(100%-15px)]">
              {/* tool rail */}
              <div className="flex w-[14px] flex-col items-center gap-[5px] border-r border-white/[0.06] bg-ui-bg py-2">
                {[0, 1, 2, 3, 4, 5, 6].map((item) => (
                  <span
                    key={item}
                    className={`h-[4px] w-[4px] rounded-[1px] ${item === 2 ? "bg-[#60A5FA]" : "bg-white/[0.14]"}`}
                  />
                ))}
              </div>

              {/* chart */}
              <div className="relative min-w-0 flex-1">
                <div className="absolute left-2 top-1.5 z-10 flex items-center gap-1.5">
                  <span className="text-[4.6px] font-semibold text-white/75">EUR/USD</span>
                  <span className="tnum text-[4.2px] font-semibold text-[#4ADE80]">1.0854 +0.32%</span>
                  <span className="rounded-[1px] bg-white/[0.06] px-1 text-[3px] uppercase tracking-[0.12em] text-white/40">
                    M15
                  </span>
                </div>
                <div className="absolute right-1 top-1.5 z-10 flex flex-col items-end gap-[2px]">
                  {AXIS.map((label) => (
                    <span key={label} className="tnum text-[3px] text-white/25">
                      {label}
                    </span>
                  ))}
                </div>

                <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" preserveAspectRatio="none" aria-hidden="true">
                  <defs>
                    <linearGradient id="hero-area" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2FBF87" stopOpacity="0.28" />
                      <stop offset="100%" stopColor="#2FBF87" stopOpacity="0" />
                    </linearGradient>
                  </defs>

                  {[0, 1, 2, 3, 4].map((line) => {
                    const y = TOP + (line * (BOTTOM - TOP)) / 4;
                    return <line key={line} x1="0" y1={y} x2={W} y2={y} stroke="#1A2330" strokeWidth="0.6" />;
                  })}
                  {[0, 1, 2, 3, 4, 5, 6].map((line) => {
                    const x = (line * W) / 6;
                    return <line key={line} x1={x} y1={TOP} x2={x} y2={BOTTOM} stroke="#131B26" strokeWidth="0.6" />;
                  })}

                  <path
                    d={`M0,${BOTTOM} ${CANDLES.map(
                      (c, i) => `L${i * chart.slot + chart.slot / 2},${chart.y(c.close)}`
                    ).join(" ")} L${W},${BOTTOM} Z`}
                    fill="url(#hero-area)"
                  />

                  <polyline
                    points={CANDLES.map((c, i) => `${i * chart.slot + chart.slot / 2},${chart.y(c.close)}`).join(" ")}
                    fill="none"
                    stroke="#5B9DFF"
                    strokeWidth="0.8"
                    opacity="0.7"
                  />

                  {CANDLES.map((candle, index) => {
                    const up = candle.close >= candle.open;
                    const x = index * chart.slot + chart.slot / 2;
                    const top = chart.y(Math.max(candle.open, candle.close));
                    const height = Math.max(Math.abs(chart.y(candle.close) - chart.y(candle.open)), 1);
                    return (
                      <g key={index}>
                        <line
                          x1={x}
                          y1={chart.y(candle.high)}
                          x2={x}
                          y2={chart.y(candle.low)}
                          stroke={up ? "#2FBF87" : "#E5484D"}
                          strokeWidth="0.7"
                        />
                        <rect
                          x={x - chart.body / 2}
                          y={top}
                          width={chart.body}
                          height={height}
                          fill={up ? "#2FBF87" : "#E5484D"}
                        />
                      </g>
                    );
                  })}

                  <line
                    x1="0"
                    y1={chart.y(last.close)}
                    x2={W}
                    y2={chart.y(last.close)}
                    stroke="#E5484D"
                    strokeWidth="0.6"
                    strokeDasharray="3 3"
                    opacity="0.55"
                  />
                </svg>

                <span className="tnum absolute right-0 top-[52%] rounded-[1px] bg-[#C1121F] px-[2px] py-[1px] text-[3.4px] font-bold text-white">
                  1.0854
                </span>
                <div className="absolute bottom-1 left-2 flex items-center gap-1.5 text-[3px] text-white/30">
                  <span className="h-[3px] w-[6px] rounded-full bg-[#5B9DFF]" /> MA 20
                  <span className="h-[3px] w-[6px] rounded-full bg-[#E5484D]" /> Last
                </div>
              </div>

              {/* watchlist */}
              <div className="w-[62px] border-l border-white/[0.06] bg-ui-bg">
                <p className="border-b border-white/[0.06] px-1.5 py-[2.5px] text-[3px] uppercase tracking-[0.12em] text-white/25">
                  Watchlist
                </p>
                {WATCH.map(([symbol, value, change, up]) => (
                  <div key={symbol} className="flex items-center justify-between gap-1 px-1.5 py-[2.5px]">
                    <span className="text-[3.4px] font-medium text-white/60">{symbol}</span>
                    <span className="flex items-baseline gap-0.5">
                      <span className="tnum text-[3.4px] font-semibold text-white/75">{value}</span>
                      <span className={`tnum text-[2.8px] ${up ? "text-[#4ADE80]" : "text-[#F87171]"}`}>{change}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* positions table */}
            <div className="absolute inset-x-0 bottom-0 border-t border-white/[0.06] bg-ui-bg">
              <div className="flex items-center gap-2 px-2 py-[2.5px] text-[2.8px] uppercase tracking-[0.14em] text-white/20">
                <span className="w-[40px]">Instrument</span>
                <span className="w-[20px]">Sens</span>
                <span className="w-[16px]">Lots</span>
                <span className="ml-auto">Floating P&amp;L</span>
              </div>
              {ROWS.map(([symbol, side, lots, pnl]) => (
                <div key={symbol} className="flex items-center gap-2 border-t border-white/[0.03] px-2 py-[2.5px]">
                  <span className="w-[40px] text-[3.2px] font-semibold text-white/70">{symbol}</span>
                  <span className={`w-[20px] text-[3px] font-bold ${side === "BUY" ? "text-[#4ADE80]" : "text-[#F87171]"}`}>
                    {side}
                  </span>
                  <span className="tnum w-[16px] text-[3px] text-white/45">{lots}</span>
                  <span className={`tnum ml-auto text-[3.2px] font-semibold ${pnl.startsWith("+") ? "text-[#4ADE80]" : "text-[#F87171]"}`}>
                    {pnl}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* order ticket */}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.5, duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        className="absolute right-[-2%] top-[30%] w-[46%] min-w-[196px] max-w-[238px] rounded-[10px] border border-white/10 bg-ui-bg/95 p-2.5 shadow-[0_34px_70px_-22px_rgba(0,0,0,0.95)] backdrop-blur"
      >
        <div className="flex items-center justify-between text-[5.5px] text-white/35">
          <span className="flex items-center gap-1">
            <span className="text-[6px] leading-none">✕</span> instrument
          </span>
          <span className="flex items-center gap-1 text-[6px] leading-none">
            <span>⋯</span>
          </span>
        </div>

        <div className="mt-2 flex items-center gap-1.5">
          <span
            className={`grid h-[9px] w-[9px] place-items-center rounded-full text-[4px] font-black ${
              gold ? "bg-gradient-to-br from-[#F5D06B] to-[#C99A2E] text-[#3A2A05]" : "bg-gradient-to-br from-[#F7931A] to-[#C46A00] text-white"
            }`}
          >
            {gold ? "Au" : "₿"}
          </span>
          <span className="text-[7.5px] font-bold tracking-[0.1em] text-white/85">{gold ? "OR" : "BITCOIN"}</span>
          <span className="ml-auto flex items-center gap-[5px] text-[5px] text-white/30">
            <span>⏱</span>
            <span>◔</span>
            <span>★</span>
          </span>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1">
          <div className="rounded-[4px] bg-ui-panel px-1.5 py-1.5">
            <p className="text-[4.6px] uppercase tracking-[0.16em] text-white/35">Vente</p>
            <p className="tnum text-[9px] font-semibold leading-tight text-white">{fmt(bid)}</p>
          </div>
          <div className="rounded-[4px] bg-ui-raised px-1.5 py-1.5">
            <p className="text-[4.6px] uppercase tracking-[0.16em] text-white/35">Achat</p>
            <p className="tnum text-[9px] font-semibold leading-tight text-white">{fmt(ask)}</p>
          </div>
        </div>

        <div className="mt-1.5 flex items-center justify-between text-[4.8px] text-white/35">
          <span>
            Spread <span className="tnum text-white/60">{spread.toFixed(2)}</span>
          </span>
          <span>
            Levier <span className="tnum text-white/60">1:400</span>
          </span>
        </div>

        <div className="mt-1.5 rounded-[2px] bg-[#1E7FE0] py-[3px] text-center text-[3.8px] font-bold uppercase tracking-[0.16em] text-white">
          Trading en un clic activé
        </div>
      </motion.div>

      {/* floating pnl chip */}
      <motion.div
        initial={{ opacity: 0, x: -12 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ delay: 0.75, duration: 0.6 }}
        className="absolute bottom-[6%] left-[2%] flex items-center gap-2 rounded-[8px] border border-white/10 bg-ui-bg/95 px-2.5 py-1.5 shadow-[0_20px_45px_-18px_rgba(0,0,0,0.9)] backdrop-blur"
      >
        <span className="grid h-5 w-5 place-items-center rounded-[4px] bg-[#26A69A]/15 text-[8px] font-bold text-[#4ADE80]">▲</span>
        <div>
          <p className="text-[4.6px] uppercase tracking-[0.14em] text-white/35">Clôturé · XAU/USD</p>
          <p className="tnum text-[8px] font-bold leading-tight text-[#4ADE80]">+$318.40</p>
        </div>
      </motion.div>
    </div>
  );
}