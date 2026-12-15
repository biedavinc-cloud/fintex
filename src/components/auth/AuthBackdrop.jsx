import { motion } from "framer-motion";
import { useMarketQuotes } from "@/hooks/useLivePrices";
import { formatChange, formatPrice, getInstrument } from "@/lib/instruments";

// Deterministic candle field: the auth backdrop never re-randomises between renders.
const CANDLES = (() => {
  let seed = 5;
  let value = 120;
  const rand = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  return Array.from({ length: 44 }, () => {
    const open = value;
    const close = open + (rand() - 0.45) * 12;
    const high = Math.max(open, close) + rand() * 6;
    const low = Math.min(open, close) - rand() * 6;
    value = close;
    return { open, high, low, close };
  });
})();

const W = 900;
const H = 260;

// Decorative chips and ticker, fed by the live feed (instruments without a quote are skipped).
const CHIPS = [
  { symbol: "EUR/USD", style: { top: "16%", left: "4%" }, delay: 0 },
  { symbol: "XAU/USD", style: { top: "26%", right: "5%" }, delay: 1.1 },
  { symbol: "ETH/USD", style: { top: "62%", left: "7%" }, delay: 0.6 },
  { symbol: "BTC/USD", style: { top: "70%", right: "7%" }, delay: 1.7 },
];

const TICKER = ["EUR/USD", "GBP/USD", "USD/JPY", "XAU/USD", "DJ30.c", "US100.c", "BTC/USD", "ETH/USD", "SOL/USD", "USOIL.c"];

export default function AuthBackdrop() {
  const { quotes } = useMarketQuotes();
  const live = (symbol) => {
    const quote = quotes[symbol];
    const inst = getInstrument(symbol);
    if (!quote || !inst) return null;
    return { price: formatPrice(quote.mid, inst.digits), change: formatChange(quote.change_pct), up: quote.change_pct >= 0 };
  };
  const chips = CHIPS.map((chip) => ({ ...chip, ...live(chip.symbol) })).filter((chip) => chip.price);
  const ticker = TICKER.map((symbol) => ({ symbol, ...live(symbol) })).filter((row) => row.price);
  const max = Math.max(...CANDLES.map((c) => c.high));
  const min = Math.min(...CANDLES.map((c) => c.low));
  const span = max - min || 1;
  const slot = W / CANDLES.length;
  const y = (value) => H - ((value - min) / span) * (H - 20);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <div className="absolute inset-0 bg-[radial-gradient(120%_110%_at_15%_0%,#FFFFFF_0%,#F2F5FA_45%,#E6ECF5_100%)] dark:bg-[radial-gradient(120%_110%_at_15%_0%,#12203A_0%,#080F1C_45%,#050A12_100%)]" />
      <motion.div
        className="absolute -left-32 top-1/3 h-[420px] w-[420px] rounded-full bg-[#C1121F]/10 blur-[130px] dark:bg-[#7F1020]/30"
        animate={{ opacity: [0.4, 0.8, 0.4], scale: [1, 1.1, 1] }}
        transition={{ duration: 11, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        className="absolute -right-24 top-0 h-[360px] w-[360px] rounded-full bg-[#0EA5E9]/10 blur-[120px]"
        animate={{ opacity: [0.6, 1, 0.6] }}
        transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
      />
      <div className="absolute inset-0 opacity-[0.06] [background-image:radial-gradient(#64748B_1px,transparent_1px)] dark:opacity-[0.05] dark:[background-image:radial-gradient(#7EA6FF_1px,transparent_1px)] [background-size:26px_26px]" />

      {/* candle field */}
      <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-x-0 bottom-16 h-[46vh] w-full opacity-25 dark:opacity-45" preserveAspectRatio="none">
        {[0, 1, 2, 3].map((line) => (
          <line
            key={line}
            x1="0"
            y1={(line * H) / 4}
            x2={W}
            y2={(line * H) / 4}
            className="stroke-[#CBD5E1] dark:stroke-[#1A2330]"
            strokeWidth="1"
          />
        ))}
        {CANDLES.map((candle, index) => {
          const up = candle.close >= candle.open;
          const x = index * slot + slot / 2;
          const top = y(Math.max(candle.open, candle.close));
          const height = Math.max(Math.abs(y(candle.close) - y(candle.open)), 1.5);
          return (
            <g key={index}>
              <line x1={x} y1={y(candle.high)} x2={x} y2={y(candle.low)} stroke={up ? "#2FBF87" : "#E5484D"} strokeWidth="1.2" />
              <rect x={x - slot * 0.28} y={top} width={slot * 0.56} height={height} fill={up ? "#2FBF87" : "#E5484D"} />
            </g>
          );
        })}
        <motion.line
          x1="0"
          x2={W}
          y1={H * 0.35}
          y2={H * 0.35}
          initial={{ y1: H * 0.35, y2: H * 0.35 }}
          stroke="#E5484D"
          strokeWidth="1.2"
          strokeDasharray="8 6"
          animate={{ y1: [H * 0.35, H * 0.6, H * 0.4, H * 0.35], y2: [H * 0.35, H * 0.6, H * 0.4, H * 0.35] }}
          transition={{ duration: 12, repeat: Infinity, ease: "easeInOut" }}
        />
      </svg>

      {/* floating quotes */}
      {chips.map((chip) => (
        <motion.div
          key={chip.symbol}
          className="absolute hidden items-center gap-2 rounded-full border border-border bg-white/85 px-3 py-1.5 shadow-sm backdrop-blur sm:flex dark:border-white/10 dark:bg-[#0A1220]/80 dark:shadow-none"
          style={chip.style}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: [0, -10, 0] }}
          transition={{ opacity: { duration: 0.8, delay: chip.delay }, y: { duration: 7 + chip.delay, repeat: Infinity, ease: "easeInOut" } }}
        >
          <span className="text-[10px] font-semibold tracking-wide text-ink/55 dark:text-white/60">{chip.symbol}</span>
          <span className="tnum text-[10.5px] font-semibold text-ink dark:text-white">{chip.price}</span>
          <span className={`tnum text-[9.5px] font-semibold ${chip.up ? "text-[#059669] dark:text-[#4ADE80]" : "text-[#DC2626] dark:text-[#F87171]"}`}>{chip.change}</span>
        </motion.div>
      ))}

      {/* ticker */}
      <div className="absolute inset-x-0 bottom-0 overflow-hidden border-t border-border bg-card/80 py-2 dark:border-white/[0.06] dark:bg-ui-bg/80">
        <div className="ticker-track gap-8" style={{ animationDuration: `${Math.max(40, ticker.length * 3.6)}s` }}>
          {[...ticker, ...ticker].map(({ symbol, price, up }, index) => (
            <span key={`${symbol}-${index}`} className="flex items-center gap-2 pr-8">
              <span className="text-[10px] font-semibold tracking-[0.08em] text-ink/50 dark:text-white/45">{symbol}</span>
              <span className="tnum text-[10.5px] font-semibold text-ink/80 dark:text-white/80">{price}</span>
              <span className={`h-1 w-1 rounded-full ${up ? "bg-[#4ADE80]" : "bg-[#F87171]"}`} />
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}