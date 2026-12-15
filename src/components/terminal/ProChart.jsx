import { useCallback, useEffect, useRef, useState } from "react";
import {
  BarChart3,
  Camera,
  ChevronsUpDown,
  Circle,
  Eraser,
  Lock,
  Magnet,
  Maximize2,
  Minimize2,
  Minus,
  MousePointer2,
  MoveHorizontal,
  MoveVertical,
  RectangleHorizontal,
  Spline,
  StickyNote,
  Tag,
  TrendingUp,
  Unlock,
} from "lucide-react";
import { useMarketQuotes } from "@/hooks/useLivePrices";
import { getLang, t } from "@/i18n/core";
import { UI_COLORS } from "@/lib/ui-colors";
import { useTheme } from "@/lib/ThemeContext";
import { positionPnl } from "@/lib/instruments";
import { bidAsk } from "@/lib/pricing";

// Fintex's own chart (KLineChart, Apache-2.0): years of history loaded while scrolling back, drawing tools
// saved per instrument in the browser, indicators, chart types, screenshot and full screen — styled with the
// platform palette. The last candle follows the live execution quote.

// Theme-dependent entries are replaced on every day / night switch (see the theme effect below).
const PALETTE = {
  bg: UI_COLORS.dark.inset,
  panel: UI_COLORS.dark.panel,
  border: UI_COLORS.dark.line,
  grid: "rgba(31, 41, 55, 0.55)",
  text: UI_COLORS.dark.muted,
  strong: UI_COLORS.dark.strong,
  up: "#10B981",
  down: "#EF4444",
  gold: "#C8A96A",
  blue: "#3B82F6",
};

const TIMEFRAMES = [
  { key: "M1", label: "1m", period: { type: "minute", span: 1 } },
  { key: "M5", label: "5m", period: { type: "minute", span: 5 } },
  { key: "M15", label: "15m", period: { type: "minute", span: 15 } },
  { key: "H1", label: "1h", period: { type: "hour", span: 1 } },
  { key: "H4", label: "4h", period: { type: "hour", span: 4 } },
  { key: "D1", label: "1J", period: { type: "day", span: 1 } },
  { key: "W1", label: "1S", period: { type: "week", span: 1 } },
  { key: "MN1", label: "1M", period: { type: "month", span: 1 } },
];
const TF_MS = { M1: 60e3, M5: 300e3, M15: 900e3, H1: 3600e3, H4: 14400e3, D1: 86400e3, W1: 604800e3 };

const CHART_TYPES = [
  { key: "candle_solid", label: "Bougies" },
  { key: "candle_stroke", label: "Bougies creuses" },
  { key: "ohlc", label: "Barres OHLC" },
  { key: "area", label: "Zone" },
];

const MAIN_INDICATORS = [
  ["MA", "Moyennes mobiles (MA)"],
  ["EMA", "Moyennes exponentielles (EMA)"],
  ["BOLL", "Bandes de Bollinger"],
  ["SAR", "SAR parabolique"],
];
const SUB_INDICATORS = [
  ["VOL", "Volume"],
  ["MACD", "MACD"],
  ["RSI", "RSI"],
  ["KDJ", "Stochastique (KDJ)"],
  ["CCI", "CCI"],
  ["WR", "Williams %R"],
];

const TOOLS = [
  { key: "segment", icon: TrendingUp, label: "Ligne de tendance" },
  { key: "rayLine", icon: Spline, label: "Demi-droite" },
  { key: "horizontalStraightLine", icon: MoveHorizontal, label: "Ligne horizontale" },
  { key: "verticalStraightLine", icon: MoveVertical, label: "Ligne verticale" },
  { key: "priceLine", icon: Minus, label: "Niveau de prix" },
  { key: "parallelStraightLine", icon: ChevronsUpDown, label: "Canal parallèle" },
  { key: "fibonacciLine", icon: BarChart3, label: "Retracement de Fibonacci" },
  { key: "fxRect", icon: RectangleHorizontal, label: "Zone (rectangle)" },
  { key: "fxCircle", icon: Circle, label: "Cercle" },
  { key: "simpleAnnotation", icon: StickyNote, label: "Annotation" },
  { key: "simpleTag", icon: Tag, label: "Étiquette de prix" },
];

const chartStyles = (type) => ({
  grid: {
    horizontal: { color: PALETTE.grid, style: "dashed", dashedValue: [2, 3] },
    vertical: { color: PALETTE.grid, style: "dashed", dashedValue: [2, 3] },
  },
  candle: {
    type,
    bar: {
      upColor: PALETTE.up,
      downColor: PALETTE.down,
      noChangeColor: PALETTE.text,
      upBorderColor: PALETTE.up,
      downBorderColor: PALETTE.down,
      noChangeBorderColor: PALETTE.text,
      upWickColor: PALETTE.up,
      downWickColor: PALETTE.down,
      noChangeWickColor: PALETTE.text,
    },
    area: {
      lineColor: PALETTE.up,
      lineSize: 2,
      backgroundColor: [
        { offset: 0, color: "rgba(16, 185, 129, 0.01)" },
        { offset: 1, color: "rgba(16, 185, 129, 0.22)" },
      ],
    },
    priceMark: {
      high: { color: PALETTE.text },
      low: { color: PALETTE.text },
      last: {
        upColor: PALETTE.up,
        downColor: PALETTE.down,
        noChangeColor: PALETTE.text,
        line: { style: "dashed", dashedValue: [3, 3], size: 1 },
        text: { color: "#04231A", borderRadius: 2, paddingLeft: 4, paddingRight: 4 },
      },
    },
    tooltip: {
      showRule: "follow_cross",
      showType: "standard",
      title: { show: false },
      legend: { color: PALETTE.text, size: 11 },
    },
  },
  indicator: {
    lines: [
      { color: PALETTE.gold, size: 1 },
      { color: PALETTE.blue, size: 1 },
      { color: "#A855F7", size: 1 },
      { color: "#F59E0B", size: 1 },
      { color: "#22D3EE", size: 1 },
    ],
    bars: [{ upColor: "rgba(16,185,129,0.55)", downColor: "rgba(239,68,68,0.55)", noChangeColor: PALETTE.text }],
    tooltip: { legend: { color: PALETTE.text, size: 11 } },
    lastValueMark: { show: false },
  },
  xAxis: {
    axisLine: { color: PALETTE.border },
    tickLine: { color: PALETTE.border },
    tickText: { color: PALETTE.text, size: 11 },
  },
  yAxis: {
    axisLine: { color: PALETTE.border },
    tickLine: { color: PALETTE.border },
    tickText: { color: PALETTE.text, size: 11 },
  },
  separator: { color: PALETTE.border, activeBackgroundColor: "rgba(200,169,106,0.12)" },
  crosshair: {
    horizontal: {
      line: { color: "rgba(156,163,175,0.55)", dashedValue: [3, 3] },
      text: { backgroundColor: PALETTE.panel, borderColor: PALETTE.border, color: PALETTE.strong },
    },
    vertical: {
      line: { color: "rgba(156,163,175,0.55)", dashedValue: [3, 3] },
      text: { backgroundColor: PALETTE.panel, borderColor: PALETTE.border, color: PALETTE.strong },
    },
  },
  overlay: {
    line: { color: PALETTE.gold, size: 1.5 },
    point: {
      color: PALETTE.gold,
      borderColor: "rgba(200,169,106,0.35)",
      activeColor: PALETTE.gold,
      activeBorderColor: "rgba(200,169,106,0.35)",
    },
    polygon: { color: "rgba(200,169,106,0.12)", borderColor: PALETTE.gold },
    rect: { color: "rgba(200,169,106,0.12)", borderColor: PALETTE.gold },
    circle: { color: "rgba(200,169,106,0.10)", borderColor: PALETTE.gold },
    text: { color: "#04231A", backgroundColor: PALETTE.gold, borderColor: PALETTE.gold },
  },
});

let registered = false;
async function loadKline() {
  const lib = await import("klinecharts");
  if (!registered) {
    registered = true;
    lib.registerLocale("fr-FR", {
      time: "Heure : ",
      open: "Ouv. : ",
      high: "Haut : ",
      low: "Bas : ",
      close: "Clôt. : ",
      volume: "Vol. : ",
      change: "Var. : ",
      turnover: "Montant : ",
      second: "s",
      minute: "min",
      hour: "h",
      day: "j",
      week: "sem.",
      month: "mois",
      year: "an",
    });
    // Trading levels (open positions, SL / TP, pending orders): a full-width line with a label on the left
    // and the price on the axis. Drawn by the platform, not editable.
    const tag = (color) => ({
      style: "fill",
      color: "#FFFFFF",
      size: 10.5,
      weight: 600,
      backgroundColor: color,
      borderSize: 0,
      borderRadius: 2,
      paddingLeft: 5,
      paddingRight: 5,
      paddingTop: 3,
      paddingBottom: 3,
    });
    lib.registerOverlay({
      name: "fxLevel",
      totalStep: 2,
      needDefaultPointFigure: false,
      needDefaultXAxisFigure: false,
      needDefaultYAxisFigure: false,
      createPointFigures: ({ coordinates, bounding, overlay }) => {
        const y = coordinates[0]?.y;
        if (!Number.isFinite(y)) return [];
        const d = overlay.extendData ?? {};
        return [
          {
            type: "line",
            ignoreEvent: true,
            attrs: { coordinates: [{ x: 0, y }, { x: bounding.width, y }] },
            styles: { style: d.dashed ? "dashed" : "solid", dashedValue: [5, 4], size: d.dashed ? 1 : 1.5, color: d.color },
          },
          { type: "text", ignoreEvent: true, attrs: { x: 6, y, text: d.label, align: "left", baseline: "middle" }, styles: tag(d.color) },
        ];
      },
      createYAxisFigures: ({ coordinates, bounding, overlay, chart }) => {
        const y = coordinates[0]?.y;
        if (!Number.isFinite(y)) return [];
        const d = overlay.extendData ?? {};
        const precision = chart.getSymbol()?.pricePrecision ?? 2;
        return { type: "text", ignoreEvent: true, attrs: { x: 0, y, text: Number(overlay.points[0].value).toFixed(precision), align: "left", baseline: "middle" }, styles: tag(d.color) };
      },
    });
    // A closed trade: entry and exit joined by a dashed line, with the result at the exit.
    lib.registerOverlay({
      name: "fxTrade",
      totalStep: 3,
      needDefaultPointFigure: false,
      needDefaultXAxisFigure: false,
      needDefaultYAxisFigure: false,
      createPointFigures: ({ coordinates, overlay }) => {
        if (coordinates.length < 2 || !coordinates.every((c) => Number.isFinite(c.x) && Number.isFinite(c.y))) return [];
        const [a, b] = coordinates;
        const d = overlay.extendData ?? {};
        return [
          { type: "line", ignoreEvent: true, attrs: { coordinates: [a, b] }, styles: { style: "dashed", dashedValue: [3, 3], size: 1, color: d.color } },
          { type: "circle", ignoreEvent: true, attrs: { x: a.x, y: a.y, r: 4 }, styles: { style: "fill", color: d.sideColor } },
          { type: "circle", ignoreEvent: true, attrs: { x: b.x, y: b.y, r: 4 }, styles: { style: "stroke_fill", color: PALETTE.bg, borderColor: d.color, borderSize: 2 } },
          { type: "text", ignoreEvent: true, attrs: { x: b.x + 7, y: b.y, text: d.label, align: "left", baseline: "middle" }, styles: tag(d.color) },
        ];
      },
    });
    // Rectangle zone and circle: drawn with two clicks.
    lib.registerOverlay({
      name: "fxRect",
      totalStep: 3,
      needDefaultPointFigure: true,
      needDefaultXAxisFigure: true,
      needDefaultYAxisFigure: true,
      createPointFigures: ({ coordinates }) => {
        if (coordinates.length < 2) return [];
        const [a, b] = coordinates;
        return [
          {
            type: "polygon",
            attrs: { coordinates: [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }] },
            styles: { style: "stroke_fill" },
          },
        ];
      },
    });
    lib.registerOverlay({
      name: "fxCircle",
      totalStep: 3,
      needDefaultPointFigure: true,
      needDefaultXAxisFigure: true,
      needDefaultYAxisFigure: true,
      createPointFigures: ({ coordinates }) => {
        if (coordinates.length < 2) return [];
        const [a, b] = coordinates;
        return [{ type: "circle", attrs: { x: a.x, y: a.y, r: Math.hypot(b.x - a.x, b.y - a.y) }, styles: { style: "stroke_fill" } }];
      },
    });
  }
  return lib;
}

async function fetchBars(symbol, timeframe, before) {
  const params = new URLSearchParams({ symbol, tf: timeframe, count: "500" });
  if (before) params.set("before", String(before));
  const response = await fetch(`/api/candles?${params.toString()}`);
  if (!response.ok) return [];
  const body = await response.json();
  return (body.candles ?? [])
    .map((c) => ({ timestamp: c.t, open: c.o, high: c.h, low: c.l, close: c.c, volume: c.v || 0 }))
    .sort((a, b) => a.timestamp - b.timestamp);
}

const storageKey = (symbol) => `fx_draw:${symbol}`;
const readStore = (key, fallback) => {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
};
const writeStore = (key, value) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or unavailable.
  }
};

const fmtUsd = (value) => `${value >= 0 ? "+" : "−"}$${Math.abs(value).toFixed(2)}`;

export default function ProChart({
  instrument,
  height = "clamp(360px, 62vh, 720px)",
  forceTheme = null,
  positions = [],
  pendingOrders = [],
  closedTrades = [],
  tier = "prime",
}) {
  const symbol = instrument.symbol;
  const hostRef = useRef(null);
  const wrapRef = useRef(null);
  const chartRef = useRef(null);
  const libRef = useRef(null);
  const subscriberRef = useRef(null);
  const lastBarRef = useRef(null);
  const [timeframe, setTimeframe] = useState(() => (typeof window === "undefined" ? "H1" : readStore("fx_chart_tf", "H1")));
  const [chartType, setChartType] = useState(() =>
    typeof window === "undefined" ? "candle_solid" : readStore("fx_chart_type", "candle_solid")
  );
  const [indicators, setIndicators] = useState(() =>
    typeof window === "undefined" ? { main: ["MA"], sub: ["VOL"] } : readStore("fx_chart_ind", { main: ["MA"], sub: ["VOL"] })
  );
  const [menu, setMenu] = useState(null);
  const [magnet, setMagnet] = useState(false);
  const [locked, setLocked] = useState(false);
  const [activeTool, setActiveTool] = useState(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [ready, setReady] = useState(false);
  const [empty, setEmpty] = useState(false);
  const { quotes } = useMarketQuotes();
  const quote = quotes[symbol];

  // Save every drawing of this instrument (name + anchor points) so it is back on the next visit.
  const persistDrawings = useCallback(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const saved = chart
      .getOverlays()
      .filter((overlay) => overlay.groupId === "fx_drawings")
      .map((overlay) => ({
        name: overlay.name,
        points: overlay.points.map((p) => ({ timestamp: p.timestamp, value: p.value })),
        extendData: overlay.extendData ?? null,
      }));
    writeStore(storageKey(symbol), saved);
  }, [symbol]);

  // Create the chart once.
  useEffect(() => {
    let disposed = false;
    loadKline().then((lib) => {
      if (disposed || !hostRef.current) return;
      libRef.current = lib;
      const chart = lib.init(hostRef.current, {
        locale: getLang() === "en" ? "en-US" : "fr-FR",
        // The viewer's own time zone.
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
        styles: chartStyles(chartType),
      });
      chartRef.current = chart;
      // The library gives its canvas tabindex="1", which breaks the page's keyboard order.
      hostRef.current.querySelectorAll('[tabindex="1"]').forEach((node) => node.setAttribute("tabindex", "0"));
      setReady(true);
    });
    const observer = new ResizeObserver(() => chartRef.current?.resize());
    if (wrapRef.current) observer.observe(wrapRef.current);
    return () => {
      disposed = true;
      observer.disconnect();
      if (chartRef.current && libRef.current) libRef.current.dispose(hostRef.current);
      chartRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Symbol / timeframe: (re)load history through the data loader, then restore the saved drawings.
  useEffect(() => {
    const chart = chartRef.current;
    if (!ready || !chart) return;
    const tf = TIMEFRAMES.find((item) => item.key === timeframe) ?? TIMEFRAMES[3];
    setEmpty(false);
    chart.removeOverlay({ groupId: "fx_drawings" });
    chart.setDataLoader({
      getBars: async ({ type, timestamp, callback }) => {
        if (type === "init") {
          const bars = await fetchBars(symbol, timeframe, null);
          lastBarRef.current = bars[bars.length - 1] ?? null;
          setEmpty(bars.length === 0);
          callback(bars, { forward: bars.length >= 50, backward: false });
          setTimeout(() => {
            for (const item of readStore(storageKey(symbol), [])) {
              chart.createOverlay({
                name: item.name,
                groupId: "fx_drawings",
                points: item.points,
                extendData: item.extendData ?? undefined,
                lock: locked,
                mode: magnet ? "weak_magnet" : "normal",
                onDrawEnd: persistDrawings,
                onPressedMoveEnd: persistDrawings,
                onRemoved: persistDrawings,
              });
            }
          }, 0);
          return;
        }
        if (type === "forward" && timestamp) {
          const older = await fetchBars(symbol, timeframe, timestamp);
          callback(older, { forward: older.length > 0, backward: false });
          return;
        }
        callback([], { forward: false, backward: false });
      },
      subscribeBar: ({ callback }) => {
        subscriberRef.current = callback;
      },
      unsubscribeBar: () => {
        subscriberRef.current = null;
      },
    });
    chart.setSymbol({ ticker: symbol, pricePrecision: instrument.digits ?? 2, volumePrecision: 0 });
    chart.setPeriod(tf.period);
    writeStore("fx_chart_tf", timeframe);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, symbol, timeframe]);

  // Live quote → last candle (new candle when the period rolls over).
  useEffect(() => {
    const push = subscriberRef.current;
    const last = lastBarRef.current;
    const price = quote?.mid;
    if (!push || !last || !Number.isFinite(price) || quote?.delayed) return;
    const span = TF_MS[timeframe];
    const now = Date.now();
    let bar;
    if (span && now >= last.timestamp + span) {
      const start = Math.floor(now / span) * span;
      bar = { timestamp: start, open: last.close, high: Math.max(last.close, price), low: Math.min(last.close, price), close: price, volume: 0 };
    } else {
      bar = { ...last, high: Math.max(last.high, price), low: Math.min(last.low, price), close: price };
    }
    lastBarRef.current = bar;
    push(bar);
  }, [quote?.mid, quote?.delayed, timeframe]);

  // Trading overlays: open positions (entry, live P&L at the closing price), their SL / TP, pending orders and
  // the trades closed on this instrument (entry → exit with the result), redrawn when they or the price change.
  const livePrice = quote?.mid;
  const tradingKey = JSON.stringify([
    positions.map((p) => [p.id, p.entry_price, p.stop_loss, p.take_profit, p.lots]),
    pendingOrders.map((o) => [o.id, o.trigger_price]),
    closedTrades.map((c) => c.id),
  ]);
  useEffect(() => {
    const chart = chartRef.current;
    if (!ready || !chart) return;
    chart.removeOverlay({ groupId: "fx_trading" });
    const level = (value, color, label, dashed = false) =>
      Number(value) > 0 &&
      chart.createOverlay({ name: "fxLevel", groupId: "fx_trading", lock: true, points: [{ value: Number(value) }], extendData: { color, label, dashed } });
    for (const position of positions) {
      const isBuy = position.side === "buy";
      const quoteNow = livePrice ? bidAsk(position.symbol, livePrice, tier) : null;
      const exit = quoteNow ? (isBuy ? quoteNow.bid : quoteNow.ask) : null;
      const pnl = exit ? positionPnl(position, exit) : null;
      const sideLabel = `${isBuy ? t("ACHAT") : t("VENTE")} ${position.lots}`;
      level(position.entry_price, isBuy ? "#10B981" : "#EF4444", pnl == null ? sideLabel : `${sideLabel} · ${fmtUsd(pnl)}`);
      level(position.stop_loss, "#EF4444", `SL · ${sideLabel}`, true);
      level(position.take_profit, "#10B981", `TP · ${sideLabel}`, true);
    }
    for (const order of pendingOrders) {
      const kind = order.order_type === "limit" ? "LIMIT" : "STOP";
      level(order.trigger_price, "#F59E0B", `${order.side === "buy" ? t("ACHAT") : t("VENTE")} ${kind} ${order.lots}`, true);
    }
    for (const trade of closedTrades) {
      const opened = Date.parse(trade.opened_at ?? trade.created_date);
      const closed = Date.parse(trade.closed_at ?? trade.updated_date);
      if (!Number.isFinite(opened) || !Number.isFinite(closed) || !(trade.close_price > 0)) continue;
      const pnl = Number(trade.pnl ?? 0);
      chart.createOverlay({
        name: "fxTrade",
        groupId: "fx_trading",
        lock: true,
        points: [
          { timestamp: opened, value: Number(trade.entry_price) },
          { timestamp: closed, value: Number(trade.close_price) },
        ],
        extendData: { color: pnl >= 0 ? "#10B981" : "#EF4444", sideColor: trade.side === "buy" ? "#10B981" : "#EF4444", label: fmtUsd(pnl) },
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, tradingKey, livePrice, tier, symbol, timeframe]);

  // Day / night palette.
  const { theme: appTheme } = useTheme();
  const theme = forceTheme ?? appTheme;
  useEffect(() => {
    const colors = UI_COLORS[theme === "dark" ? "dark" : "light"];
    Object.assign(PALETTE, {
      bg: colors.inset,
      panel: colors.panel,
      border: colors.line,
      grid: theme === "dark" ? "rgba(31, 41, 55, 0.55)" : "rgba(148, 163, 184, 0.25)",
      text: colors.muted,
      strong: colors.strong,
    });
    if (ready) chartRef.current?.setStyles(chartStyles(chartType));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, ready]);

  // Chart type.
  useEffect(() => {
    if (!ready) return;
    chartRef.current?.setStyles({ candle: { type: chartType } });
    writeStore("fx_chart_type", chartType);
  }, [ready, chartType]);

  // Indicators.
  useEffect(() => {
    const chart = chartRef.current;
    if (!ready || !chart) return;
    chart.removeIndicator();
    for (const name of indicators.main) chart.createIndicator({ name, paneId: "candle_pane" }, true);
    for (const name of indicators.sub) chart.createIndicator({ name }, false);
    writeStore("fx_chart_ind", indicators);
  }, [ready, indicators]);

  useEffect(() => {
    if (!ready) return;
    chartRef.current?.overrideOverlay({ groupId: "fx_drawings", lock: locked, mode: magnet ? "weak_magnet" : "normal" });
  }, [ready, locked, magnet]);

  useEffect(() => {
    const onKey = (event) => event.key === "Escape" && setFullscreen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    const id = setTimeout(() => chartRef.current?.resize(), 60);
    return () => clearTimeout(id);
  }, [fullscreen]);

  const draw = (name) => {
    const chart = chartRef.current;
    if (!chart) return;
    setActiveTool(name);
    chart.createOverlay({
      name,
      groupId: "fx_drawings",
      lock: locked,
      mode: magnet ? "weak_magnet" : "normal",
      onDrawEnd: (event) => {
        setActiveTool(null);
        persistDrawings(event);
      },
      onPressedMoveEnd: persistDrawings,
      onRemoved: persistDrawings,
    });
  };

  const clearDrawings = () => {
    chartRef.current?.removeOverlay({ groupId: "fx_drawings" });
    writeStore(storageKey(symbol), []);
    setActiveTool(null);
  };

  const toggleIndicator = (group, name) =>
    setIndicators((current) => ({
      ...current,
      [group]: current[group].includes(name) ? current[group].filter((item) => item !== name) : [...current[group], name],
    }));

  const screenshot = () => {
    const url = chartRef.current?.getConvertPictureUrl(true, "png", PALETTE.bg);
    if (!url) return;
    const link = document.createElement("a");
    link.href = url;
    link.download = `fintex-${symbol.replace(/[^A-Za-z0-9]/g, "")}-${timeframe}.png`;
    link.click();
  };

  const iconButton = "grid h-8 w-8 shrink-0 place-items-center text-ui-muted transition-colors hover:bg-ui-raised hover:text-ui-strong";

  return (
    <div
      ref={wrapRef}
      className={`flex min-w-0 flex-col border border-ui-line bg-ui-inset ${fullscreen ? "fixed inset-0 z-[80]" : "relative"}`}
      style={fullscreen ? undefined : { height }}
    >
      {/* Top toolbar: timeframes, chart type, indicators, actions */}
      <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-ui-line px-1.5 py-1 [scrollbar-width:none]">
        <div className="flex shrink-0 items-center">
          {TIMEFRAMES.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTimeframe(item.key)}
              className={`h-7 shrink-0 px-2 text-[11px] font-semibold tabular-nums transition-colors ${
                timeframe === item.key ? "bg-ui-raised text-ui-strong" : "text-ui-subtle hover:text-ui-strong"
              }`}
            >
              {getLang() === "en" ? item.label.replace("J", "D").replace("S", "W") : item.label}
            </button>
          ))}
        </div>
        <span className="mx-1 h-5 w-px shrink-0 bg-ui-line" />
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setMenu(menu === "type" ? null : "type")}
            className="h-7 px-2 text-[11px] font-semibold text-ui-muted hover:text-ui-strong"
          >
            {CHART_TYPES.find((item) => item.key === chartType)?.label ?? "Bougies"} ▾
          </button>
        </div>
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setMenu(menu === "ind" ? null : "ind")}
            className="h-7 px-2 text-[11px] font-semibold text-ui-muted hover:text-ui-strong"
          >
            Indicateurs{indicators.main.length + indicators.sub.length ? ` (${indicators.main.length + indicators.sub.length})` : ""} ▾
          </button>
        </div>
        <div className="ml-auto flex shrink-0 items-center">
          <button type="button" onClick={screenshot} className={iconButton} title={t("Capture du graphique")} aria-label={t("Capture du graphique")}>
            <Camera className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setFullscreen((value) => !value)}
            className={iconButton}
            title={t(fullscreen ? "Quitter le plein écran" : "Plein écran")}
            aria-label={t(fullscreen ? "Quitter le plein écran" : "Plein écran")}
          >
            {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {menu && (
        <>
          <button type="button" aria-label={t("Fermer")} className="fixed inset-0 z-[85] cursor-default" onClick={() => setMenu(null)} />
          <div className="absolute left-2 top-10 z-[90] w-[min(320px,calc(100%-16px))] border border-ui-line bg-ui-panel p-1.5 shadow-2xl">
            {menu === "type" &&
              CHART_TYPES.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setChartType(item.key);
                    setMenu(null);
                  }}
                  className={`block w-full px-2.5 py-1.5 text-left text-[11.5px] ${
                    chartType === item.key ? "bg-ui-raised text-ui-strong" : "text-ui-muted hover:bg-ui-raised"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            {menu === "ind" && (
              <div className="grid gap-2">
                {[
                  ["main", "Sur le graphique", MAIN_INDICATORS],
                  ["sub", "Sous le graphique", SUB_INDICATORS],
                ].map(([group, title, list]) => (
                  <div key={group}>
                    <p className="px-1 pb-1 text-[9px] font-semibold uppercase tracking-[0.16em] text-ui-subtle">{title}</p>
                    <div className="grid grid-cols-2 gap-1">
                      {list.map(([name, label]) => {
                        const on = indicators[group].includes(name);
                        return (
                          <button
                            key={name}
                            type="button"
                            onClick={() => toggleIndicator(group, name)}
                            className={`border px-2 py-1.5 text-left text-[10.5px] ${
                              on ? "border-[#C8A96A]/60 bg-[#C8A96A]/10 text-ui-strong" : "border-ui-line text-ui-muted hover:border-ui-line2"
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      <div className="flex min-h-0 flex-1 flex-col-reverse md:flex-row">
        {/* Drawing tools: vertical rail on desktop, scrollable row on mobile */}
        <div className="flex shrink-0 items-center gap-0.5 overflow-x-auto border-t border-ui-line px-1 py-1 [scrollbar-width:none] md:flex-col md:overflow-y-auto md:overflow-x-hidden md:border-r md:border-t-0 md:px-1 md:py-1.5">
          <button
            type="button"
            onClick={() => setActiveTool(null)}
            className={`${iconButton} ${activeTool === null ? "bg-ui-raised text-ui-strong" : ""}`}
            title={t("Curseur")}
            aria-label={t("Curseur")}
          >
            <MousePointer2 className="h-3.5 w-3.5" />
          </button>
          {TOOLS.map((tool) => (
            <button
              key={tool.key}
              type="button"
              onClick={() => draw(tool.key)}
              className={`${iconButton} ${activeTool === tool.key ? "bg-[#C8A96A]/15 text-[#C8A96A]" : ""}`}
              title={t(tool.label)}
              aria-label={t(tool.label)}
            >
              <tool.icon className="h-3.5 w-3.5" />
            </button>
          ))}
          <span className="mx-1 h-5 w-px shrink-0 bg-ui-line md:mx-0 md:my-1 md:h-px md:w-5" />
          <button
            type="button"
            onClick={() => setMagnet((value) => !value)}
            className={`${iconButton} ${magnet ? "bg-ui-raised text-[#C8A96A]" : ""}`}
            title={t("Aimant (accroche aux prix OHLC)")}
            aria-label={t("Aimant (accroche aux prix OHLC)")}
          >
            <Magnet className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setLocked((value) => !value)}
            className={`${iconButton} ${locked ? "bg-ui-raised text-[#C8A96A]" : ""}`}
            title={t(locked ? "Déverrouiller les tracés" : "Verrouiller les tracés")}
            aria-label={t(locked ? "Déverrouiller les tracés" : "Verrouiller les tracés")}
          >
            {locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={clearDrawings}
            className={`${iconButton} hover:text-[#EF4444]`}
            title={t("Effacer tous les tracés")}
            aria-label={t("Effacer tous les tracés")}
          >
            <Eraser className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="relative min-h-0 min-w-0 flex-1">
          <div ref={hostRef} className="absolute inset-0" />
          {!ready && (
            <div className="absolute inset-0 grid place-items-center text-[11px] text-ui-subtle">{t("Chargement du graphique…")}</div>
          )}
          {ready && empty && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center text-[11px] text-ui-subtle">
              {t("Historique indisponible pour cette unité de temps.")}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
