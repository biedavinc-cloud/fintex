// Live market data for the CFD book.
//
//   FX majors   Kraken spot FX (EUR/USD, GBP/USD, EUR/GBP, AUD/USD), real bid/ask, no key, 24/5.
//   Crypto      Binance public market data (data-api.binance.vision, no key): 24h ticker with real bid/ask;
//               Kraken public API (no key) when Binance refuses the edge location.
//   FX, metals, Twelve Data REST (/quote, /time_series) with the API key stored in the super admin vault
//   indices,    "twelvedata". Twelve Data's free Basic plan is for evaluation only and not licensed for
//   energies    commercial use: production needs a paid plan (Grow covers FX, metals and commodities; US indices
//               need Grow or higher).
//
// Quotes are cached in Postgres (market_quotes) and refreshed by whichever request finds them stale first
// (single-flight lock in market_feed_state), so provider usage does not grow with the number of visitors.
import { query, queryOne } from "@/lib/db.server";
import { INSTRUMENTS, getInstrument } from "@/lib/instruments";
import { getPspCredentials, vaultReady } from "@/lib/vault.server";

const BINANCE = "https://data-api.binance.vision/api/v3";
const KRAKEN = "https://api.kraken.com/0/public";
const TWELVE = "https://api.twelvedata.com";

export const CRYPTO_REFRESH_S = 1;
const DEFAULT_TWELVE_REFRESH_S = 20;

const BINANCE_SYMBOLS = {
  "BTC/USD": "BTCUSDT",
  "ETH/USD": "ETHUSDT",
  "SOL/USD": "SOLUSDT",
  "XRP/USD": "XRPUSDT",
  "BNB/USD": "BNBUSDT",
  "ADA/USD": "ADAUSDT",
  "DOGE/USD": "DOGEUSDT",
  "LTC/USD": "LTCUSDT",
  "DOT/USD": "DOTUSDT",
  "AVAX/USD": "AVAXUSDT",
  "LINK/USD": "LINKUSDT",
  "TRX/USD": "TRXUSDT",
  "BCH/USD": "BCHUSDT",
};
// Kraken public market data: fallback when Binance refuses the edge location (HTTP 403/451 in some regions).
// Response keys are Kraken's internal pair names (XXBTZUSD…) or the requested altname (SOLUSD).
const KRAKEN_PAIRS = {
  "BTC/USD": ["XBTUSD", "XXBTZUSD"],
  "ETH/USD": ["ETHUSD", "XETHZUSD"],
  "SOL/USD": ["SOLUSD", "SOLUSD"],
  "XRP/USD": ["XRPUSD", "XXRPZUSD"],
  "ADA/USD": ["ADAUSD", "ADAUSD"],
  "DOGE/USD": ["XDGUSD", "XDGUSD"],
  "LTC/USD": ["LTCUSD", "XLTCZUSD"],
  "DOT/USD": ["DOTUSD", "DOTUSD"],
  "AVAX/USD": ["AVAXUSD", "AVAXUSD"],
  "LINK/USD": ["LINKUSD", "LINKUSD"],
  "TRX/USD": ["TRXUSD", "TRXUSD"],
  "BCH/USD": ["BCHUSD", "BCHUSD"],
};
// Spot FX majors traded on Kraken (real bid/ask, no key): live 24/5 without spending Twelve Data credits.
const KRAKEN_FX = {
  "EUR/USD": ["EURUSD", "ZEURZUSD"],
  "GBP/USD": ["GBPUSD", "ZGBPZUSD"],
  "EUR/GBP": ["EURGBP", "EURGBP"],
  "AUD/USD": ["AUDUSD", "AUDUSD"],
  "USD/CHF": ["USDCHF", "USDCHF"],
  "USD/CAD": ["USDCAD", "ZUSDZCAD"],
  "EUR/CHF": ["EURCHF", "EURCHF"],
};
// FX crosses priced from their two live legs (EUR/JPY = EUR/USD × USD/JPY…), as brokers do for crosses: no
// extra feed, always consistent with the majors. [leg A, leg B, "mul" | "div"].
const SYNTHETIC_FX = {
  "EUR/JPY": ["EUR/USD", "USD/JPY", "mul"],
  "GBP/JPY": ["GBP/USD", "USD/JPY", "mul"],
  "AUD/JPY": ["AUD/USD", "USD/JPY", "mul"],
  "NZD/JPY": ["NZD/USD", "USD/JPY", "mul"],
  "CAD/JPY": ["USD/JPY", "USD/CAD", "div"],
  "CHF/JPY": ["USD/JPY", "USD/CHF", "div"],
  "EUR/AUD": ["EUR/USD", "AUD/USD", "div"],
  "EUR/CAD": ["EUR/USD", "USD/CAD", "mul"],
  "GBP/CHF": ["GBP/USD", "USD/CHF", "mul"],
  "GBP/AUD": ["GBP/USD", "AUD/USD", "div"],
  "AUD/CAD": ["AUD/USD", "USD/CAD", "mul"],
};
// US stock CFDs: Yahoo Finance real-time quotes during the New York session (09:30-16:00 ET, weekdays).
const YAHOO_STOCKS = {
  AAPL: "AAPL",
  MSFT: "MSFT",
  NVDA: "NVDA",
  TSLA: "TSLA",
  AMZN: "AMZN",
  GOOGL: "GOOGL",
  META: "META",
  NFLX: "NFLX",
  AMD: "AMD",
  COIN: "COIN",
};
export const STOCKS_REFRESH_S = 15;
const nyClock = (now = new Date()) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23" })
      .formatToParts(now)
      .map((part) => [part.type, part.value])
  );
  return { day: parts.weekday, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
};
export const usSessionOpen = (now = new Date()) => {
  const { day, minutes } = nyClock(now);
  return !["Sat", "Sun"].includes(day) && minutes >= 570 && minutes < 960;
};
export const FX_REFRESH_S = 2;
// FX trades from Sunday 22:00 to Friday 22:00 UTC.
const fxSessionOpen = (now = new Date()) => {
  const day = now.getUTCDay();
  const hour = now.getUTCHours();
  if (day === 6) return false;
  if (day === 5) return hour < 22;
  if (day === 0) return hour >= 22;
  return true;
};
const krakenRow = (result, desk) => result?.[KRAKEN_PAIRS[desk][1]] ?? result?.[KRAKEN_PAIRS[desk][0]];

// Twelve Data tickers for the desk's CFDs. Overridable from the vault (field symbol_map, JSON).
const TWELVE_SYMBOLS = {
  "EUR/USD": "EUR/USD",
  "GBP/USD": "GBP/USD",
  "USD/JPY": "USD/JPY",
  "EUR/GBP": "EUR/GBP",
  "AUD/USD": "AUD/USD",
  "US500.c": "SPX",
  "US100.c": "NDX",
  "DJ30.c": "DJI",
  // DE40.c: Twelve Data's "DAX" is an ETF, not the index — served by Yahoo (^GDAXI) or OANDA instead.
  "XAU/USD": "XAU/USD",
  "XAG/USD": "XAG/USD",
  "XPT/USD": "XPT/USD",
  "XPD/USD": "XPD/USD",
  "USOIL.c": "WTI/USD",
  "UKOIL.c": "XBR/USD",
  XNGUSD: "NG/USD",
};

// ---- free sources for the other asset classes ------------------------------------------------------
// gold-api.com: free real-time spot metals, no key, 6 requests/second, usage on websites allowed.
const GOLD_API = "https://api.gold-api.com/price";
const METALS = { "XAU/USD": "XAU", "XAG/USD": "XAG", "XPT/USD": "XPT", "XPD/USD": "XPD" };
// Yahoo Finance chart API (no key): FX is near real-time; futures/indices are delayed (~10-15 min) and are
// shown for information only (never tradable).
const YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart";
const YAHOO_LIVE = { "USD/JPY": "JPY=X", "NZD/USD": "NZDUSD=X", "USD/ZAR": "ZAR=X", "USD/MXN": "MXN=X" };
const YAHOO_DELAYED = {
  "US500.c": "ES=F",
  "US100.c": "NQ=F",
  "DJ30.c": "YM=F",
  "DE40.c": "^GDAXI",
  "USOIL.c": "CL=F",
  "UKOIL.c": "BZ=F",
  XNGUSD: "NG=F",
  "UK100.c": "^FTSE",
  "JP225.c": "^N225",
  "FRA40.c": "^FCHI",
  "EU50.c": "^STOXX50E",
  "AUS200.c": "^AXJO",
  "HK50.c": "^HSI",
};
// Capital.com Open API (free with a Capital.com account, demo or live): real-time bid/ask for indices and
// energies, which the free sources only provide delayed. Market identifiers ("epics") can be overridden from
// the vault (symbol_map JSON).
const CAPITAL_EPICS = {
  "US500.c": "US500",
  "US100.c": "US100",
  "DJ30.c": "US30",
  "DE40.c": "DE40",
  "UK100.c": "UK100",
  "JP225.c": "J225",
  "FRA40.c": "FR40",
  "EU50.c": "EU50",
  "AUS200.c": "AU200",
  "HK50.c": "HK50",
  "USOIL.c": "OIL_CRUDE",
  "UKOIL.c": "OIL_BRENT",
  XNGUSD: "NATURALGAS",
};
export const CAPITAL_REFRESH_S = 1;
// Futures used to draw metal charts when no paid feed is configured (rescaled to the spot price).
const YAHOO_METAL_FUTURES = { "XAU/USD": "GC=F", "XAG/USD": "SI=F", "XPT/USD": "PL=F", "XPD/USD": "PA=F" };
// OANDA v20 (free practice account or live account, personal access token): real-time bid/ask for every
// non-crypto CFD of the desk. Takes over all of them when the "oanda" vault is filled in.
const OANDA_SYMBOLS = {
  "EUR/USD": "EUR_USD",
  "GBP/USD": "GBP_USD",
  "USD/JPY": "USD_JPY",
  "EUR/GBP": "EUR_GBP",
  "AUD/USD": "AUD_USD",
  "US500.c": "SPX500_USD",
  "US100.c": "NAS100_USD",
  "DJ30.c": "US30_USD",
  "DE40.c": "DE30_EUR",
  "XAU/USD": "XAU_USD",
  "XAG/USD": "XAG_USD",
  "XPT/USD": "XPT_USD",
  "XPD/USD": "XPD_USD",
  "USOIL.c": "WTICO_USD",
  "UKOIL.c": "BCO_USD",
  XNGUSD: "NATGAS_USD",
  "USD/CHF": "USD_CHF",
  "USD/CAD": "USD_CAD",
  "NZD/USD": "NZD_USD",
  "EUR/JPY": "EUR_JPY",
  "GBP/JPY": "GBP_JPY",
  "AUD/JPY": "AUD_JPY",
  "CAD/JPY": "CAD_JPY",
  "CHF/JPY": "CHF_JPY",
  "NZD/JPY": "NZD_JPY",
  "EUR/CHF": "EUR_CHF",
  "EUR/AUD": "EUR_AUD",
  "EUR/CAD": "EUR_CAD",
  "GBP/CHF": "GBP_CHF",
  "GBP/AUD": "GBP_AUD",
  "AUD/CAD": "AUD_CAD",
  "USD/ZAR": "USD_ZAR",
  "USD/MXN": "USD_MXN",
  "UK100.c": "UK100_GBP",
  "JP225.c": "JP225_USD",
  "FRA40.c": "FR40_EUR",
  "EU50.c": "EU50_EUR",
  "AUS200.c": "AU200_AUD",
  "HK50.c": "HK33_HKD",
};
export const FREE_REFRESH_S = 2;
export const OANDA_REFRESH_S = 2;
export const DELAYED_REFRESH_S = 60;

export const isCrypto = (symbol) => Boolean(BINANCE_SYMBOLS[symbol]);

const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
};

async function fetchJson(url, timeoutMs = 6000) {
  const response = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs) });
  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error(`Réponse illisible (HTTP ${response.status}, ${new URL(url).host})`);
  }
  if (!response.ok) throw new Error(`${body?.msg || body?.message || `HTTP ${response.status}`} (${new URL(url).host})`);
  return body;
}

// ---- configuration --------------------------------------------------------------------------------

let configCache = { at: 0, value: null };

async function twelveConfig() {
  if (Date.now() - configCache.at < 60_000 && configCache.value) return configCache.value;
  let creds = {};
  if (vaultReady()) creds = await getPspCredentials("twelvedata").catch(() => ({}));
  let map = { ...TWELVE_SYMBOLS };
  if (creds.symbol_map) {
    try {
      map = { ...map, ...JSON.parse(creds.symbol_map) };
    } catch {
      console.error("market_data", "symbol_map JSON invalide dans le coffre twelvedata");
    }
  }
  let oanda = {};
  if (vaultReady()) oanda = await getPspCredentials("oanda").catch(() => ({}));
  let capital = {};
  if (vaultReady()) capital = await getPspCredentials("capitalcom").catch(() => ({}));
  const capitalOn = Boolean(capital.api_key && capital.identifier && capital.password);
  let capitalEpics = { ...CAPITAL_EPICS };
  if (capital.symbol_map) {
    try {
      capitalEpics = { ...capitalEpics, ...JSON.parse(capital.symbol_map) };
    } catch {
      console.error("market_data", "symbol_map JSON invalide dans le coffre capitalcom");
    }
  }
  const oandaOn = Boolean(oanda.api_token);
  const apiKey = oandaOn ? null : creds.api_key || null;
  const requested = Math.max(5, Number(creds.refresh_seconds) || DEFAULT_TWELVE_REFRESH_S);
  const plan = apiKey ? await twelvePlan(apiKey) : null;
  const meta = apiKey ? await readTwelveMeta() : { blocked: [] };
  // Symbols Twelve Data is asked for: everything not already served live by a free source.
  const freeLive = (desk) => KRAKEN_FX[desk] || METALS[desk] || YAHOO_LIVE[desk];
  const tickers = [
    ...new Set(Object.entries(map).filter(([desk]) => getInstrument(desk) && !isCrypto(desk) && !freeLive(desk)).map(([, t]) => t)),
  ];
  const available = tickers.filter((ticker) => !meta.blocked.includes(ticker));
  // Each /quote symbol costs one credit. Stay within the plan's per-minute and daily credits: fetch at most
  // `batch` symbols per call (rotating through the list), keep 2 credits a minute and 40 % of the daily
  // credits for chart history (/time_series), and space calls accordingly.
  const perMinute = plan?.minute ? Math.max(1, plan.minute - 2) : available.length || 1;
  const batch = Math.max(1, Math.min(available.length || 1, perMinute));
  let refresh = requested;
  if (plan?.minute) refresh = Math.max(refresh, Math.ceil((60 * batch) / perMinute));
  if (plan?.daily) refresh = Math.max(refresh, Math.ceil((86400 * batch) / (plan.daily * 0.6)));
  const cycle = refresh * Math.max(1, Math.ceil(available.length / batch));
  // One source per instrument, best first.
  const sources = {};
  for (const inst of INSTRUMENTS) {
    const desk = inst.symbol;
    if (isCrypto(desk)) sources[desk] = "crypto";
    else if (oandaOn && OANDA_SYMBOLS[desk]) sources[desk] = "oanda";
    else if (capitalOn && YAHOO_DELAYED[desk] && capitalEpics[desk]) sources[desk] = "capital";
    else if (KRAKEN_FX[desk]) sources[desk] = "fx";
    else if (METALS[desk]) sources[desk] = "metals";
    else if (YAHOO_LIVE[desk]) sources[desk] = "yahoo";
    else if (SYNTHETIC_FX[desk]) sources[desk] = "synthetic";
    else if (YAHOO_STOCKS[desk]) sources[desk] = "stocks";
    else if (apiKey && map[desk] && available.includes(map[desk])) sources[desk] = "twelvedata";
    else if (YAHOO_DELAYED[desk]) sources[desk] = "delayed";
  }
  const value = {
    apiKey,
    requested,
    refresh,
    cycle,
    batch,
    plan,
    map,
    blocked: meta.blocked,
    available,
    sources,
    capital: capitalOn
      ? { apiKey: capital.api_key, identifier: capital.identifier, password: capital.password, env: capital.environment === "live" ? "live" : "demo", epics: capitalEpics }
      : null,
    oanda: oandaOn ? { token: oanda.api_token, env: oanda.environment === "live" ? "live" : "practice", accountId: oanda.account_id || null } : null,
  };
  configCache = { at: Date.now(), value };
  return value;
}

// Plan limits (credits per minute / per day) from Twelve Data's free usage endpoint, cached for an hour.
let planCache = { key: null, at: 0, value: null };
async function twelvePlan(apiKey) {
  if (planCache.key === apiKey && Date.now() - planCache.at < 3_600_000) return planCache.value;
  let value = null;
  try {
    const body = await fetchJson(`${TWELVE}/api_usage?apikey=${encodeURIComponent(apiKey)}`, 5000);
    if (body?.status !== "error") {
      value = {
        category: body.plan_category ?? null,
        minute: Number(body.plan_limit) || null,
        daily: Number(body.plan_daily_limit) || null,
      };
    }
  } catch (error) {
    console.warn("market_data_plan", error?.message ?? error);
  }
  planCache = { key: apiKey, at: Date.now(), value };
  return value;
}

// Symbols the plan refuses (HTTP 403 per symbol) and the rotation cursor, kept in market_feed_state.
async function readTwelveMeta() {
  const row = await queryOne("select last_error from market_feed_state where source = 'twelvedata_meta'");
  try {
    const meta = JSON.parse(row?.last_error ?? "{}");
    const fresh = meta.blocked_at && Date.now() - Date.parse(meta.blocked_at) < 6 * 3_600_000;
    return { blocked: fresh && Array.isArray(meta.blocked) ? meta.blocked : [], cursor: Number(meta.cursor) || 0, blocked_at: meta.blocked_at };
  } catch {
    return { blocked: [], cursor: 0 };
  }
}

async function writeTwelveMeta(meta) {
  await query(
    `insert into market_feed_state (source, last_attempt, last_error) values ('twelvedata_meta', now(), $1)
     on conflict (source) do update set last_error = excluded.last_error`,
    [JSON.stringify(meta)]
  );
}

export function clearMarketConfigCache() {
  configCache = { at: 0, value: null };
}

// ---- providers ------------------------------------------------------------------------------------

async function fetchBinanceQuotes() {
  const symbols = Object.values(BINANCE_SYMBOLS);
  const url = `${BINANCE}/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(symbols))}`;
  const rows = await fetchJson(url);
  const bySource = Object.fromEntries(Object.entries(BINANCE_SYMBOLS).map(([desk, src]) => [src, desk]));
  const out = [];
  for (const row of rows) {
    const symbol = bySource[row.symbol];
    const bid = num(row.bidPrice);
    const ask = num(row.askPrice);
    const mid = bid && ask ? (bid + ask) / 2 : num(row.lastPrice);
    if (!symbol || !mid) continue;
    out.push({
      symbol,
      mid,
      bid,
      ask,
      change_pct: Number(row.priceChangePercent) || 0,
      market_open: true,
      quote_time: new Date(Number(row.closeTime) || Date.now()).toISOString(),
      source: "binance",
    });
  }
  return out;
}

async function fetchKrakenQuotes() {
  const pairs = Object.values(KRAKEN_PAIRS).map(([alt]) => alt).join(",");
  const body = await fetchJson(`${KRAKEN}/Ticker?pair=${pairs}`);
  if (body?.error?.length) throw new Error(body.error.join(", "));
  const out = [];
  for (const symbol of Object.keys(KRAKEN_PAIRS)) {
    const row = krakenRow(body.result, symbol);
    const bid = num(row?.b?.[0]);
    const ask = num(row?.a?.[0]);
    const last = num(row?.c?.[0]);
    const open = num(row?.o);
    const mid = bid && ask ? (bid + ask) / 2 : last;
    if (!mid) continue;
    out.push({
      symbol,
      mid,
      bid,
      ask,
      change_pct: open && last ? ((last - open) / open) * 100 : 0,
      market_open: true,
      quote_time: new Date().toISOString(),
      source: "kraken",
    });
  }
  return out;
}

async function fetchKrakenFxQuotes() {
  const body = await fetchJson(`${KRAKEN}/Ticker?pair=${Object.values(KRAKEN_FX).map(([alt]) => alt).join(",")}`);
  if (body?.error?.length) throw new Error(body.error.join(", "));
  const open = fxSessionOpen();
  const out = [];
  for (const [symbol, [alt, key]] of Object.entries(KRAKEN_FX)) {
    const row = body.result?.[key] ?? body.result?.[alt];
    const bid = num(row?.b?.[0]);
    const ask = num(row?.a?.[0]);
    const dayOpen = num(row?.o);
    if (!bid || !ask) continue;
    const mid = (bid + ask) / 2;
    // A wide book means the pair is momentarily illiquid on Kraken: skip it rather than quote it.
    if ((ask - bid) / mid > 0.0006) continue;
    out.push({
      symbol,
      mid,
      bid,
      ask,
      change_pct: dayOpen ? ((mid - dayOpen) / dayOpen) * 100 : 0,
      market_open: open,
      quote_time: new Date().toISOString(),
      source: "kraken_fx",
    });
  }
  return out;
}

// Daily reference price per symbol (first quote of the FX day, which starts at 22:00 UTC) for sources that
// give no daily change (gold-api, OANDA pricing).
async function withDayChange(quotes) {
  if (!quotes.length) return quotes;
  const day = new Date(Date.now() + 2 * 3_600_000).toISOString().slice(0, 10);
  const row = await queryOne("select last_error from market_feed_state where source = 'day_open'");
  let meta = {};
  try {
    meta = JSON.parse(row?.last_error ?? "{}");
  } catch {
    meta = {};
  }
  if (meta.day !== day) meta = { day, opens: {} };
  let changed = false;
  for (const quote of quotes) {
    if (!meta.opens[quote.symbol]) {
      meta.opens[quote.symbol] = quote.mid;
      changed = true;
    }
    const open = meta.opens[quote.symbol];
    quote.change_pct = open ? ((quote.mid - open) / open) * 100 : 0;
  }
  if (changed) {
    await query(
      `insert into market_feed_state (source, last_attempt, last_error) values ('day_open', now(), $1)
       on conflict (source) do update set last_error = excluded.last_error`,
      [JSON.stringify(meta)]
    );
  }
  return quotes;
}

const assigned = (config, source) => Object.keys(config.sources).filter((desk) => config.sources[desk] === source);

async function fetchMetalQuotes(config) {
  const desks = assigned(config, "metals");
  const open = fxSessionOpen();
  const rows = await Promise.all(
    desks.map(async (desk) => {
      const body = await fetchJson(`${GOLD_API}/${METALS[desk]}`, 5000).catch(() => null);
      const mid = num(body?.price);
      if (!mid) return null;
      return {
        symbol: desk,
        mid,
        bid: null,
        ask: null,
        change_pct: 0,
        market_open: open,
        quote_time: body.updatedAt ? new Date(body.updatedAt).toISOString() : new Date().toISOString(),
        source: "gold-api",
      };
    })
  );
  return withDayChange(rows.filter(Boolean));
}

async function yahooQuote(ticker) {
  const response = await fetch(`${YAHOO}/${encodeURIComponent(ticker)}?interval=1m&range=1d`, {
    headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0 (compatible; FintexBot/1.0)" },
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error(`Yahoo HTTP ${response.status}`);
  const meta = (await response.json())?.chart?.result?.[0]?.meta;
  const mid = num(meta?.regularMarketPrice);
  if (!mid) throw new Error("Yahoo : cotation absente");
  const prev = num(meta.chartPreviousClose ?? meta.previousClose);
  return { mid, prev, time: Number(meta.regularMarketTime) * 1000 };
}

// `half` (0 / 1) splits the delayed list in two batches refreshed on different requests.
async function fetchYahooQuotes(config, source, half = null) {
  const desks = assigned(config, source).filter((_, index) => half === null || index % 2 === half);
  const table = source === "yahoo" ? YAHOO_LIVE : YAHOO_DELAYED;
  const rows = await Promise.all(
    desks.map(async (desk) => {
      try {
        const q = await yahooQuote(table[desk]);
        const age = Date.now() - q.time;
        return {
          symbol: desk,
          mid: q.mid,
          bid: null,
          ask: null,
          change_pct: q.prev ? ((q.mid - q.prev) / q.prev) * 100 : 0,
          market_open: source === "yahoo" ? fxSessionOpen() : age < 30 * 60_000,
          quote_time: new Date(q.time).toISOString(),
          source: source === "yahoo" ? "yahoo" : "delayed",
        };
      } catch (error) {
        console.warn("market_data_yahoo", desk, error?.message ?? error);
        return null;
      }
    })
  );
  const out = rows.filter(Boolean);
  if (desks.length && !out.length) throw new Error("Yahoo Finance indisponible");
  return out;
}

const OANDA_BASE = { practice: "https://api-fxpractice.oanda.com", live: "https://api-fxtrade.oanda.com" };
let oandaAccount = { token: null, id: null };

async function oandaRequest(config, path) {
  const response = await fetch(`${OANDA_BASE[config.oanda.env]}${path}`, {
    headers: { Authorization: `Bearer ${config.oanda.token}`, Accept: "application/json", "Accept-Datetime-Format": "UNIX" },
    signal: AbortSignal.timeout(8000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`OANDA : ${body?.errorMessage || `HTTP ${response.status}`}`);
  return body;
}

async function oandaAccountId(config) {
  if (config.oanda.accountId) return config.oanda.accountId;
  if (oandaAccount.token === config.oanda.token && oandaAccount.id) return oandaAccount.id;
  const body = await oandaRequest(config, "/v3/accounts");
  const id = body.accounts?.[0]?.id;
  if (!id) throw new Error("OANDA : aucun compte associé à ce jeton");
  oandaAccount = { token: config.oanda.token, id };
  return id;
}

async function fetchOandaQuotes(config) {
  const desks = assigned(config, "oanda");
  if (!desks.length) return [];
  const account = await oandaAccountId(config);
  const body = await oandaRequest(
    config,
    `/v3/accounts/${account}/pricing?instruments=${desks.map((desk) => OANDA_SYMBOLS[desk]).join(",")}`
  );
  const byInstrument = Object.fromEntries(Object.entries(OANDA_SYMBOLS).map(([desk, inst]) => [inst, desk]));
  const out = [];
  for (const price of body.prices ?? []) {
    const desk = byInstrument[price.instrument];
    const bid = num(price.bids?.[0]?.price ?? price.closeoutBid);
    const ask = num(price.asks?.[0]?.price ?? price.closeoutAsk);
    if (!desk || !bid || !ask) continue;
    out.push({
      symbol: desk,
      mid: (bid + ask) / 2,
      bid,
      ask,
      change_pct: 0,
      market_open: price.tradeable !== false,
      quote_time: new Date(Number(price.time) * 1000 || Date.now()).toISOString(),
      source: "oanda",
    });
  }
  return withDayChange(out);
}

export async function testOanda(creds) {
  const config = { oanda: { token: creds.api_token, env: creds.environment === "live" ? "live" : "practice", accountId: creds.account_id || null } };
  const account = await oandaAccountId(config);
  const body = await oandaRequest(config, `/v3/accounts/${account}/pricing?instruments=SPX500_USD,XAU_USD,WTICO_USD`);
  const shown = (body.prices ?? []).map((p) => `${p.instrument} ${p.bids?.[0]?.price ?? "?"}`).join(" · ");
  return `Compte ${account} (${config.oanda.env}) · ${shown || "aucune cotation"}`;
}

// ---- Capital.com ------------------------------------------------------------------------------------
// Session: POST /api/v1/session (X-CAP-API-KEY + login) → CST and X-SECURITY-TOKEN headers, valid 10 minutes
// after the last call. Kept per isolate and renewed after 8 minutes or on a 401.
const CAPITAL_BASE = { demo: "https://demo-api-capital.backend-capital.com", live: "https://api-capital.backend-capital.com" };
let capitalSession = { key: null, at: 0, cst: null, token: null };

async function capitalLogin(capital) {
  const response = await fetch(`${CAPITAL_BASE[capital.env]}/api/v1/session`, {
    method: "POST",
    headers: { "X-CAP-API-KEY": capital.apiKey, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ identifier: capital.identifier, password: capital.password, encryptedPassword: false }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(`Capital.com : connexion refusée (${body.errorCode ?? `HTTP ${response.status}`})`);
  }
  capitalSession = {
    key: `${capital.apiKey}:${capital.identifier}:${capital.env}`,
    at: Date.now(),
    cst: response.headers.get("CST"),
    token: response.headers.get("X-SECURITY-TOKEN"),
  };
  return capitalSession;
}

async function capitalRequest(capital, path, retry = true) {
  const key = `${capital.apiKey}:${capital.identifier}:${capital.env}`;
  const session = capitalSession.key === key && Date.now() - capitalSession.at < 8 * 60_000 && capitalSession.cst ? capitalSession : await capitalLogin(capital);
  const response = await fetch(`${CAPITAL_BASE[capital.env]}${path}`, {
    headers: { CST: session.cst, "X-SECURITY-TOKEN": session.token, Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (response.status === 401 && retry) {
    capitalSession = { key: null, at: 0, cst: null, token: null };
    return capitalRequest(capital, path, false);
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Capital.com : ${body.errorCode ?? `HTTP ${response.status}`}`);
  capitalSession.at = Date.now();
  return body;
}

async function fetchCapitalQuotes(config) {
  const desks = assigned(config, "capital");
  if (!desks.length) return [];
  const epics = desks.map((desk) => config.capital.epics[desk]);
  const body = await capitalRequest(config.capital, `/api/v1/markets?epics=${encodeURIComponent(epics.join(","))}`);
  const byEpic = Object.fromEntries(desks.map((desk) => [config.capital.epics[desk], desk]));
  const out = [];
  for (const market of body.marketDetails ?? []) {
    const epic = market.instrument?.epic ?? market.epic;
    const desk = byEpic[epic];
    const bid = num(market.snapshot?.bid);
    const ask = num(market.snapshot?.offer);
    if (!desk || !bid || !ask) continue;
    out.push({
      symbol: desk,
      mid: (bid + ask) / 2,
      bid,
      ask,
      change_pct: Number(market.snapshot?.percentageChange) || 0,
      market_open: market.snapshot?.marketStatus === "TRADEABLE",
      quote_time: new Date(Date.parse(market.snapshot?.updateTimeUTC ? `${market.snapshot.updateTimeUTC}Z` : market.snapshot?.updateTime) || Date.now()).toISOString(),
      source: "capital",
    });
  }
  return out;
}

export async function testCapital(creds) {
  const capital = { apiKey: creds.api_key, identifier: creds.identifier, password: creds.password, env: creds.environment === "live" ? "live" : "demo", epics: { ...CAPITAL_EPICS } };
  if (creds.symbol_map) Object.assign(capital.epics, JSON.parse(creds.symbol_map));
  const epics = Object.values(capital.epics);
  const body = await capitalRequest(capital, `/api/v1/markets?epics=${encodeURIComponent(epics.join(","))}`);
  const found = new Set((body.marketDetails ?? []).map((market) => market.instrument?.epic ?? market.epic));
  const missing = epics.filter((epic) => !found.has(epic));
  const sample = (body.marketDetails ?? [])
    .slice(0, 3)
    .map((market) => `${market.instrument?.epic} ${market.snapshot?.bid ?? "?"}`)
    .join(" · ");
  return `Connexion ${capital.env} OK · ${found.size}/${epics.length} marchés · ${sample}${missing.length ? ` · introuvables : ${missing.join(", ")}` : ""}`;
}

const CAPITAL_RESOLUTION = { M1: "MINUTE", M5: "MINUTE_5", M15: "MINUTE_15", H1: "HOUR", H4: "HOUR_4", D1: "DAY", W1: "WEEK" };

// Crypto quotes: Binance first, Kraken when Binance is unavailable from this location.
// Binance, then Kraken, then OKX: three independent exchanges so that one outage never freezes crypto prices.
async function fetchCryptoQuotes() {
  const errors = [];
  for (const [name, fetcher] of [
    ["binance", fetchBinanceQuotes],
    ["kraken", fetchKrakenQuotes],
    ["okx", fetchOkxQuotes],
    ["kucoin", fetchKucoinQuotes],
  ]) {
    try {
      const quotes = await fetcher();
      if (quotes.length) return quotes;
    } catch (error) {
      errors.push(`${name}: ${error?.message ?? error}`);
    }
  }
  throw new Error(errors.join(" · "));
}

async function fetchKucoinQuotes() {
  const body = await fetchJson("https://api.kucoin.com/api/v1/market/allTickers", 8000);
  if (body?.code !== "200000") throw new Error(body?.msg || "KuCoin a refusé la requête");
  const byId = new Map((body.data?.ticker ?? []).map((row) => [row.symbol, row]));
  const time = new Date(Number(body.data?.time) || Date.now()).toISOString();
  const out = [];
  for (const [desk, binance] of Object.entries(BINANCE_SYMBOLS)) {
    const row = byId.get(binance.replace(/USDT$/, "-USDT"));
    const bid = num(row?.buy);
    const ask = num(row?.sell);
    const last = num(row?.last);
    const mid = bid && ask ? (bid + ask) / 2 : last;
    if (!mid) continue;
    out.push({ symbol: desk, mid, bid, ask, change_pct: (num(row?.changeRate) || 0) * 100, market_open: true, quote_time: time, source: "kucoin" });
  }
  return out;
}

async function fetchOkxQuotes() {
  const body = await fetchJson("https://www.okx.com/api/v5/market/tickers?instType=SPOT", 8000);
  if (body?.code !== "0") throw new Error(body?.msg || "OKX a refusé la requête");
  const byId = new Map((body.data ?? []).map((row) => [row.instId, row]));
  const out = [];
  for (const [desk, binance] of Object.entries(BINANCE_SYMBOLS)) {
    const row = byId.get(binance.replace(/USDT$/, "-USDT"));
    const bid = num(row?.bidPx);
    const ask = num(row?.askPx);
    const last = num(row?.last);
    const open = num(row?.sodUtc0) || num(row?.open24h);
    const mid = bid && ask ? (bid + ask) / 2 : last;
    if (!mid) continue;
    out.push({
      symbol: desk,
      mid,
      bid,
      ask,
      change_pct: open && last ? ((last - open) / open) * 100 : 0,
      market_open: true,
      quote_time: new Date(Number(row.ts) || Date.now()).toISOString(),
      source: "okx",
    });
  }
  return out;
}

async function fetchTwelveQuotes(config) {
  if (!config.available.length) return [];
  const meta = await readTwelveMeta();
  const start = meta.cursor % config.available.length;
  const tickers = [...config.available.slice(start), ...config.available.slice(0, start)].slice(0, config.batch);
  const entries = Object.entries(config.map).filter(
    ([desk, ticker]) => getInstrument(desk) && config.sources[desk] === "twelvedata" && tickers.includes(ticker)
  );
  const url = `${TWELVE}/quote?symbol=${encodeURIComponent(tickers.join(","))}&apikey=${encodeURIComponent(config.apiKey)}`;
  const body = await fetchJson(url, 8000);
  // One symbol → the quote object itself; several → an object keyed by ticker.
  const byTicker = tickers.length === 1 ? { [tickers[0]]: body } : body;
  if (tickers.length === 1 && body?.status === "error" && body.code !== 403) throw new Error(body.message || "Twelve Data a refusé la requête");
  if (tickers.length > 1 && body?.status === "error") throw new Error(body.message || "Twelve Data a refusé la requête");
  const refused = tickers.filter((ticker) => byTicker?.[ticker]?.code === 403);
  await writeTwelveMeta({
    cursor: start + tickers.length,
    blocked: [...new Set([...meta.blocked, ...refused])],
    blocked_at: refused.length ? new Date().toISOString() : meta.blocked_at ?? null,
  });
  if (refused.length) clearMarketConfigCache();
  const out = [];
  for (const [desk, ticker] of entries) {
    const quote = byTicker?.[ticker];
    if (!quote || quote.status === "error") {
      if (quote?.message && quote.code !== 403) console.error("market_data_symbol", desk, ticker, quote.message);
      continue;
    }
    const mid = num(quote.close);
    if (!mid) continue;
    const seconds = Number(quote.last_quote_at) || Number(quote.timestamp) || Date.now() / 1000;
    out.push({
      symbol: desk,
      mid,
      bid: null,
      ask: null,
      change_pct: Number(quote.percent_change) || 0,
      market_open: quote.is_market_open !== false,
      quote_time: new Date(seconds * 1000).toISOString(),
      source: "twelvedata",
    });
  }
  return out;
}

// ---- cache & refresh ------------------------------------------------------------------------------

// Returns null when another request already refreshed the source recently, else { hadError }.
async function claim(source, seconds) {
  const row = await queryOne(
    `insert into market_feed_state (source, last_attempt) values ($1, now())
     on conflict (source) do update set last_attempt = now()
       where market_feed_state.last_attempt < now() - make_interval(secs => $2)
     returning source, last_error`,
    [source, seconds]
  );
  return row ? { hadError: Boolean(row.last_error) } : null;
}

// A price far away from the instrument's reference level (4× for CFDs, 10× for crypto) is a wrong mapping
// (an ETF instead of an index, a different unit…), never a market move: it is discarded instead of being
// shown or traded on.
function plausible(quote) {
  const ref = getInstrument(quote.symbol)?.price;
  if (!ref || !quote.mid) return Boolean(quote.mid);
  const factor = isCrypto(quote.symbol) ? 10 : 4;
  const ok = quote.mid > ref / factor && quote.mid < ref * factor;
  if (!ok) console.error("market_data_implausible", quote.symbol, quote.source, quote.mid, ref);
  return ok;
}

async function store(rawQuotes) {
  const quotes = rawQuotes.filter(plausible);
  if (!quotes.length) return;
  await query(
    `insert into market_quotes (symbol, mid, bid, ask, change_pct, market_open, quote_time, source, fetched_at)
     select symbol, mid, bid, ask, change_pct, market_open, quote_time, source, now()
       from jsonb_to_recordset($1::jsonb) as x(symbol text, mid numeric, bid numeric, ask numeric, change_pct numeric,
            market_open boolean, quote_time timestamptz, source text)
     on conflict (symbol) do update set mid = excluded.mid, bid = excluded.bid, ask = excluded.ask,
       change_pct = excluded.change_pct, market_open = excluded.market_open, quote_time = excluded.quote_time,
       source = excluded.source, fetched_at = now()`,
    [JSON.stringify(quotes)]
  );
}

// Claims several sources in one query: returns Map(source → had an error before) for those that were due.
async function claimMany(entries) {
  if (!entries.length) return new Map();
  const rows = await query(
    `insert into market_feed_state (source, last_attempt)
       select x.source, now() from jsonb_to_recordset($1::jsonb) as x(source text, secs int)
     on conflict (source) do update set last_attempt = now()
       where market_feed_state.last_attempt < now() - make_interval(secs => (
         select y.secs from jsonb_to_recordset($1::jsonb) as y(source text, secs int) where y.source = market_feed_state.source))
     returning source, last_error`,
    [JSON.stringify(entries.map(([source, secs]) => ({ source, secs: Math.max(0, Math.round(secs)) })))]
  );
  return new Map(rows.map((row) => [row.source, Boolean(row.last_error)]));
}

// "skipped" (not due), true (refreshed) or false (failed). Every network call and query counts towards the
// per-request subrequest limit of Cloudflare, so the success path costs only claim + store.
async function refreshSource(source, fetcher, seconds) {
  const claimed = await claim(source, seconds);
  if (!claimed) return "skipped";
  try {
    await store(await fetcher());
    if (claimed.hadError) await query("update market_feed_state set last_error = null where source = $1", [source]);
    return true;
  } catch (error) {
    console.error("market_data_refresh", source, error?.message ?? error);
    await query("update market_feed_state set last_error = $2 where source = $1", [source, String(error?.message ?? error).slice(0, 300)]);
    return false;
  }
}

// Refreshes every stale source (in parallel). Safe to call from many requests at once.
export async function refreshMarketData({ force = false } = {}) {
  const config = await twelveConfig();
  const has = (source) => Object.values(config.sources).includes(source);
  // Light sources: claimed together (one query), fetched in parallel, stored together (one query).
  const light = [["crypto", fetchCryptoQuotes, CRYPTO_REFRESH_S]];
  if (has("fx")) light.push(["fx", fetchKrakenFxQuotes, FX_REFRESH_S]);
  if (has("oanda")) light.push(["oanda", () => fetchOandaQuotes(config), OANDA_REFRESH_S]);
  if (has("capital")) light.push(["capital", () => fetchCapitalQuotes(config), CAPITAL_REFRESH_S]);
  if (has("metals")) light.push(["metals", () => fetchMetalQuotes(config), FREE_REFRESH_S]);
  if (has("yahoo")) light.push(["yahoo", () => fetchYahooQuotes(config, "yahoo"), FREE_REFRESH_S]);
  if (has("twelvedata")) light.push(["twelvedata", () => fetchTwelveQuotes(config), config.refresh]);
  const claimed = await claimMany(light.map(([source, , seconds]) => [source, force ? 0 : seconds]));
  const results = await Promise.all(
    light
      .filter(([source]) => claimed.has(source))
      .map(async ([source, fetcher]) => {
        try {
          return { source, quotes: await fetcher() };
        } catch (error) {
          console.error("market_data_refresh", source, error?.message ?? error);
          return { source, error: String(error?.message ?? error).slice(0, 300) };
        }
      })
  );
  await store(results.flatMap((result) => result.quotes ?? []));
  const errorUpdates = results.filter((result) => result.error || claimed.get(result.source));
  if (errorUpdates.length) {
    await query(
      `update market_feed_state s set last_error = x.error
         from jsonb_to_recordset($1::jsonb) as x(source text, error text) where s.source = x.source`,
      [JSON.stringify(errorUpdates.map((result) => ({ source: result.source, error: result.error ?? null })))]
    );
  }
  // Heavy sources (one call per ticker): at most one of them per request, so that a request never exceeds the
  // platform's subrequest limit; the next requests pick up the others.
  const heavy = [];
  if (has("stocks")) heavy.push(["stocks", fetchStockQuotes, STOCKS_REFRESH_S]);
  if (has("delayed")) {
    heavy.push(["delayed", () => fetchYahooQuotes(config, "delayed", 0), DELAYED_REFRESH_S]);
    heavy.push(["delayed2", () => fetchYahooQuotes(config, "delayed", 1), DELAYED_REFRESH_S]);
  }
  for (const [source, fetcher, seconds] of heavy) {
    if ((await refreshSource(source, fetcher, force ? 0 : seconds)) !== "skipped") break;
  }
  // Crosses after their legs.
  if (has("synthetic")) await refreshSource("synthetic", () => fetchSyntheticQuotes(config), force ? 0 : FX_REFRESH_S);
}

async function fetchSyntheticQuotes(config) {
  const legs = await readQuotes([...new Set(Object.values(SYNTHETIC_FX).flatMap(([a, b]) => [a, b]))]);
  const out = [];
  for (const [desk, [a, b, op]] of Object.entries(SYNTHETIC_FX)) {
    if (config.sources[desk] !== "synthetic") continue;
    const qa = legs[a];
    const qb = legs[b];
    // Both legs must be fresh: otherwise the cross is not quoted (and not tradable).
    if (!qa || !qb || qa.age > 30 || qb.age > 30) continue;
    const combine = (x, y) => (op === "mul" ? x * y : x / y);
    const mid = combine(qa.mid, qb.mid);
    const prevA = qa.mid / (1 + (qa.change_pct || 0) / 100);
    const prevB = qb.mid / (1 + (qb.change_pct || 0) / 100);
    const prev = combine(prevA, prevB);
    out.push({
      symbol: desk,
      mid,
      bid: null,
      ask: null,
      change_pct: prev ? ((mid - prev) / prev) * 100 : 0,
      market_open: Boolean(qa.market_open && qb.market_open),
      quote_time: new Date(Math.min(Date.parse(qa.quote_time), Date.parse(qb.quote_time))).toISOString(),
      source: "synthetic",
    });
  }
  return out;
}

async function fetchStockQuotes() {
  const open = usSessionOpen();
  const rows = await Promise.all(
    Object.entries(YAHOO_STOCKS).map(async ([desk, ticker]) => {
      try {
        const q = await yahooQuote(ticker);
        return {
          symbol: desk,
          mid: q.mid,
          bid: null,
          ask: null,
          change_pct: q.prev ? ((q.mid - q.prev) / q.prev) * 100 : 0,
          // Tradable in the New York session only, with a quote of the last 5 minutes.
          market_open: open && Date.now() - q.time < 5 * 60_000,
          quote_time: new Date(q.time).toISOString(),
          source: "stocks",
        };
      } catch (error) {
        console.warn("market_data_stocks", desk, error?.message ?? error);
        return null;
      }
    })
  );
  const out = rows.filter(Boolean);
  if (!out.length) throw new Error("Yahoo Finance indisponible (actions)");
  return out;
}

const toQuote = (row) => {
  const age = (Date.now() - new Date(row.fetched_at).getTime()) / 1000;
  return {
    symbol: row.symbol,
    mid: Number(row.mid),
    bid: row.bid === null ? null : Number(row.bid),
    ask: row.ask === null ? null : Number(row.ask),
    change_pct: Number(row.change_pct ?? 0),
    market_open: row.market_open,
    quote_time: new Date(row.quote_time).toISOString(),
    fetched_at: new Date(row.fetched_at).toISOString(),
    age,
    source: row.source,
  };
};

async function readQuotes(symbols = null) {
  const rows = symbols
    ? await query("select * from market_quotes where symbol = any($1::text[])", [symbols])
    : await query("select * from market_quotes");
  return Object.fromEntries(rows.map((row) => [row.symbol, toQuote(row)]));
}

// Every instrument's latest quote, refreshing stale sources first.
export async function getMarketSnapshot({ refresh = true } = {}) {
  // A failed refresh never hides the stored quotes (their age decides whether they can be traded).
  try {
    if (refresh) await refreshMarketData();
  } catch (error) {
    console.error("market_refresh", error?.message ?? error);
  }
  const quotes = await readQuotes();
  const config = await twelveConfig();
  const out = {};
  for (const inst of INSTRUMENTS) {
    const quote = quotes[inst.symbol];
    out[inst.symbol] = quote ? { ...quote, tradable: isTradable(quote, config), delayed: quote.source === "delayed" } : null;
  }
  return { quotes: out, feed: { crypto: true, multiAsset: Boolean(config.apiKey || config.oanda) } };
}

// A quote can be traded on if its market is open and it is recent for its source.
function isTradable(quote, config) {
  if (!quote || !quote.market_open) return false;
  // Delayed quotes are for information only; a quote from a source no longer assigned is ignored.
  if (quote.source === "delayed") return false;
  const assignedSource = config.sources?.[quote.symbol];
  const sourceOf = { binance: "crypto", kraken: "crypto", okx: "crypto", kucoin: "crypto", kraken_fx: "fx", "gold-api": "metals" };
  if (assignedSource && (sourceOf[quote.source] ?? quote.source) !== assignedSource) return false;
  const maxAge =
    quote.source === "twelvedata" ? Math.max(90, config.cycle * 1.5) : quote.source === "oanda" || quote.source === "capital" ? 15 : quote.source === "stocks" ? 45 : 30;
  return quote.age <= maxAge;
}

export class MarketClosedError extends Error {
  constructor(symbol, reason) {
    super(
      reason === "closed"
        ? `Le marché de ${symbol} est fermé.`
        : reason === "delayed"
          ? `${symbol} n'est disponible qu'en cotation différée pour le moment : il n'est pas négociable.`
          : `Cotation indisponible pour ${symbol}. Réessayez dans un instant.`
    );
    this.status = 409;
  }
}

// The execution quote for one instrument: refreshed if needed, refused when the market is closed or the
// feed is stale. Never falls back to a reference or simulated price.
export async function getLiveQuote(symbol, { maxAge = 2 } = {}) {
  if (!getInstrument(symbol)) throw new Error("Instrument inconnu");
  const config = await twelveConfig();
  // Fast path: a quote refreshed less than `maxAge` seconds ago is used as is (no round-trip to the
  // providers), which keeps execution to a few hundred milliseconds.
  let quote = (await readQuotes([symbol]))[symbol];
  if (!quote || quote.age > maxAge || !isTradable(quote, config)) {
    await refreshMarketData();
    quote = (await readQuotes([symbol]))[symbol];
  }
  if (!quote) throw new MarketClosedError(symbol, "stale");
  if (quote.source === "delayed") throw new MarketClosedError(symbol, "delayed");
  if (!quote.market_open) throw new MarketClosedError(symbol, "closed");
  if (!isTradable(quote, config)) throw new MarketClosedError(symbol, "stale");
  return quote;
}

// Last stored quotes without refreshing or freshness checks (risk sweep valuation of closed markets).
export const getStoredQuotes = readQuotes;

// ---- candles --------------------------------------------------------------------------------------

const TIMEFRAMES = {
  M1: { binance: "1m", kraken: 1, twelve: "1min", oanda: "M1", yahoo: "1m", seconds: 60, ttl: 60, yahooMaxDays: 7 },
  M5: { binance: "5m", kraken: 5, twelve: "5min", oanda: "M5", yahoo: "5m", seconds: 300, ttl: 120, yahooMaxDays: 59 },
  M15: { binance: "15m", kraken: 15, twelve: "15min", oanda: "M15", yahoo: "15m", seconds: 900, ttl: 300, yahooMaxDays: 59 },
  H1: { binance: "1h", kraken: 60, twelve: "1h", oanda: "H1", yahoo: "60m", seconds: 3600, ttl: 600, yahooMaxDays: 729 },
  H4: { binance: "4h", kraken: 240, twelve: "4h", oanda: "H4", yahoo: "60m", group: 4, seconds: 14400, ttl: 1800, yahooMaxDays: 729 },
  D1: { binance: "1d", kraken: 1440, twelve: "1day", oanda: "D", yahoo: "1d", seconds: 86400, ttl: 3600 },
  W1: { binance: "1w", kraken: 10080, twelve: "1week", oanda: "W", yahoo: "1wk", seconds: 604800, ttl: 21600 },
  MN1: { binance: "1M", kraken: null, twelve: "1month", oanda: "M", yahoo: "1mo", seconds: 2592000, ttl: 43200 },
};
export const CANDLE_TIMEFRAMES = Object.keys(TIMEFRAMES);

// Yahoo chart history (free): FX near real-time, metals from their futures rescaled to the spot quote,
// indices and energies from futures (delayed). Intraday history is limited by Yahoo (1m: 7 days,
// 5m/15m: 60 days, 1h: 2 years); daily, weekly and monthly go back decades.
const KRAKEN_FX_YAHOO = {
  "EUR/USD": "EURUSD=X",
  "GBP/USD": "GBPUSD=X",
  "EUR/GBP": "EURGBP=X",
  "AUD/USD": "AUDUSD=X",
  "USD/CHF": "CHF=X",
  "USD/CAD": "CAD=X",
  "EUR/CHF": "EURCHF=X",
  // Crosses: chart history from Yahoo's own cross rates.
  ...Object.fromEntries(Object.keys(SYNTHETIC_FX).map((desk) => [desk, `${desk.replace("/", "")}=X`])),
};

async function yahooCandles(symbol, timeframe, count, before) {
  const ticker = YAHOO_LIVE[symbol] || KRAKEN_FX_YAHOO[symbol] || YAHOO_METAL_FUTURES[symbol] || YAHOO_DELAYED[symbol] || YAHOO_STOCKS[symbol];
  if (!ticker) return null;
  const tf = TIMEFRAMES[timeframe];
  const group = tf.group ?? 1;
  const end = Math.floor((before ?? Date.now()) / 1000);
  const oldest = tf.yahooMaxDays ? Math.floor(Date.now() / 1000) - tf.yahooMaxDays * 86400 : 0;
  if (end <= oldest) return [];
  // Markets close at night/weekends: ask for a wider window than count × interval.
  const start = Math.max(oldest, end - Math.ceil(count * tf.seconds * 1.7));
  const response = await fetch(
    `${YAHOO}/${encodeURIComponent(ticker)}?interval=${tf.yahoo}&period1=${start}&period2=${end}&includePrePost=false`,
    { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0 (compatible; FintexBot/1.0)" }, signal: AbortSignal.timeout(9000) }
  );
  if (!response.ok) throw new Error(`Yahoo HTTP ${response.status}`);
  const result = (await response.json())?.chart?.result?.[0];
  const q = result?.indicators?.quote?.[0] ?? {};
  let rows = (result?.timestamp ?? [])
    .map((t, i) => ({ t: t * 1000, o: q.open?.[i], h: q.high?.[i], l: q.low?.[i], c: q.close?.[i], v: q.volume?.[i] ?? 0 }))
    .filter((r) => [r.o, r.h, r.l, r.c].every((x) => Number.isFinite(x)) && (!before || r.t < before));
  if (group > 1) {
    const grouped = [];
    for (const row of rows) {
      const bucket = Math.floor(row.t / (tf.seconds * 1000)) * tf.seconds * 1000;
      const last = grouped[grouped.length - 1];
      if (last && last.t === bucket) {
        last.h = Math.max(last.h, row.h);
        last.l = Math.min(last.l, row.l);
        last.c = row.c;
        last.v += row.v;
      } else grouped.push({ ...row, t: bucket });
    }
    rows = grouped;
  }
  rows = rows.slice(-count);
  // Metal futures trade at a premium to spot: rescale so the series lines up with the live spot price.
  if (YAHOO_METAL_FUTURES[symbol] && rows.length) {
    const spot = (await readQuotes([symbol]))[symbol]?.mid;
    const meta = result?.meta;
    const ref = num(meta?.regularMarketPrice) ?? rows[rows.length - 1].c;
    const ratio = spot && ref ? spot / ref : 1;
    rows = rows.map((r) => ({ ...r, o: r.o * ratio, h: r.h * ratio, l: r.l * ratio, c: r.c * ratio }));
  }
  return rows;
}

const krakenCandles = (rows, count) =>
  (rows ?? [])
    .slice(-count)
    .map((r) => ({ t: Number(r[0]) * 1000, o: Number(r[1]), h: Number(r[2]), l: Number(r[3]), c: Number(r[4]), v: Number(r[6]) }));

async function fetchCandles(symbol, timeframe, count, before) {
  const tf = TIMEFRAMES[timeframe];
  if (isCrypto(symbol)) {
    try {
      const end = before ? `&endTime=${before - 1}` : "";
      const rows = await fetchJson(`${BINANCE}/klines?symbol=${BINANCE_SYMBOLS[symbol]}&interval=${tf.binance}&limit=${Math.min(count, 1000)}${end}`);
      return rows.map((r) => ({ t: Number(r[0]), o: Number(r[1]), h: Number(r[2]), l: Number(r[3]), c: Number(r[4]), v: Number(r[5]) }));
    } catch {
      // Kraken keeps the latest 720 bars only.
      if (before || !tf.kraken || !KRAKEN_PAIRS[symbol]) return [];
      const body = await fetchJson(`${KRAKEN}/OHLC?pair=${KRAKEN_PAIRS[symbol][0]}&interval=${tf.kraken}`);
      if (body?.error?.length) throw new Error(body.error.join(", "));
      return krakenCandles(krakenRow(body.result, symbol), count);
    }
  }
  const config = await twelveConfig();
  if (config.capital && config.sources[symbol] === "capital" && CAPITAL_RESOLUTION[timeframe]) {
    const epic = config.capital.epics[symbol];
    const to = before ? `&to=${new Date(before - 1000).toISOString().slice(0, 19)}` : "";
    const body = await capitalRequest(config.capital, `/api/v1/prices/${encodeURIComponent(epic)}?resolution=${CAPITAL_RESOLUTION[timeframe]}&max=${Math.min(count, 1000)}${to}`);
    const mid = (price) => (Number(price?.bid) + Number(price?.ask ?? price?.bid)) / 2;
    const candles = (body.prices ?? []).map((p) => ({
      t: Date.parse(`${p.snapshotTimeUTC}Z`),
      o: mid(p.openPrice),
      h: mid(p.highPrice),
      l: mid(p.lowPrice),
      c: mid(p.closePrice),
      v: Number(p.lastTradedVolume) || 0,
    }));
    if (candles.length) return candles.filter((c) => Number.isFinite(c.t) && Number.isFinite(c.c));
  }
  if (config.oanda && OANDA_SYMBOLS[symbol]) {
    const to = before ? `&to=${Math.floor(before / 1000) - 1}` : "";
    const body = await oandaRequest(config, `/v3/instruments/${OANDA_SYMBOLS[symbol]}/candles?granularity=${tf.oanda}&count=${Math.min(count, 5000)}&price=M${to}`);
    return (body.candles ?? []).map((c) => ({
      t: Math.round(Number(c.time) * 1000),
      o: Number(c.mid.o),
      h: Number(c.mid.h),
      l: Number(c.mid.l),
      c: Number(c.mid.c),
      v: Number(c.volume ?? 0),
    }));
  }
  if (config.sources[symbol] === "twelvedata" && !before) {
    const url = `${TWELVE}/time_series?symbol=${encodeURIComponent(config.map[symbol])}&interval=${tf.twelve}&outputsize=${Math.min(count, 5000)}&timezone=UTC&apikey=${encodeURIComponent(config.apiKey)}`;
    const body = await fetchJson(url, 8000);
    if (body?.status === "error") throw new Error(body.message);
    return (body.values ?? [])
      .map((v) => ({
        t: Date.parse(`${v.datetime.replace(" ", "T")}${v.datetime.length > 10 ? "Z" : "T00:00:00Z"}`),
        o: Number(v.open),
        h: Number(v.high),
        l: Number(v.low),
        c: Number(v.close),
        v: Number(v.volume ?? 0),
      }))
      .reverse();
  }
  try {
    const rows = await yahooCandles(symbol, timeframe, count, before);
    if (rows) return rows;
  } catch (error) {
    // FX majors: Kraken's latest bars when Yahoo is unreachable.
    if (!KRAKEN_FX[symbol] || before || !tf.kraken) throw error;
  }
  if (KRAKEN_FX[symbol] && !before && tf.kraken) {
    const [alt, key] = KRAKEN_FX[symbol];
    const body = await fetchJson(`${KRAKEN}/OHLC?pair=${alt}&interval=${tf.kraken}`);
    if (body?.error?.length) throw new Error(body.error.join(", "));
    return krakenCandles(body.result?.[key] ?? body.result?.[alt], count);
  }
  return [];
}

// Latest candles are cached per (symbol, timeframe, size); older history (`before`) is fetched on demand
// when the trader scrolls back.
export async function getCandles(symbol, timeframe, { count = 72, before = null } = {}) {
  const tf = TIMEFRAMES[timeframe];
  if (!getInstrument(symbol) || !tf) throw Object.assign(new Error("Paramètres invalides"), { status: 400 });
  count = Math.max(20, Math.min(1000, Math.round(count)));
  if (before) {
    try {
      return (await fetchCandles(symbol, timeframe, count, before)).filter((c) => c.t < before);
    } catch (error) {
      console.error("market_candles_history", symbol, timeframe, error?.message ?? error);
      return [];
    }
  }
  const key = count > 120 ? `${timeframe}:${count}` : timeframe;
  const cached = await queryOne("select candles, fetched_at from market_candles where symbol = $1 and timeframe = $2", [symbol, key]);
  if (cached && (Date.now() - new Date(cached.fetched_at).getTime()) / 1000 < tf.ttl) return cached.candles;

  let candles = null;
  try {
    candles = await fetchCandles(symbol, timeframe, count, null);
  } catch (error) {
    console.error("market_candles", symbol, timeframe, error?.message ?? error);
  }
  if (candles?.length) {
    await query(
      `insert into market_candles (symbol, timeframe, candles, fetched_at) values ($1, $2, $3::jsonb, now())
       on conflict (symbol, timeframe) do update set candles = excluded.candles, fetched_at = now()`,
      [symbol, key, JSON.stringify(candles)]
    );
    return candles;
  }
  return cached?.candles ?? [];
}

// Feed health for the back-office.
export async function marketFeedStatus() {
  const [states, config, counts] = await Promise.all([
    query("select source, last_attempt, last_error from market_feed_state where source not in ('twelvedata_meta', 'day_open', 'binance')"),
    twelveConfig(),
    query("select source, count(*)::int as n, max(fetched_at) as last from market_quotes group by source"),
  ]);
  return {
    multiAssetConfigured: Boolean(config.apiKey || config.oanda),
    oanda: Boolean(config.oanda),
    assignments: config.sources,
    refreshSeconds: config.refresh,
    requestedSeconds: config.requested,
    cycleSeconds: config.cycle,
    batch: config.batch,
    plan: config.plan,
    unavailable: Object.entries(config.map)
      .filter(([desk, ticker]) => getInstrument(desk) && config.blocked?.includes(ticker))
      .map(([desk]) => desk),
    sources: states.map((s) => {
      const providerOf = { crypto: ["binance", "kraken", "okx", "kucoin"], fx: ["kraken_fx"], metals: ["gold-api"] };
      const members = counts.filter((c) => (providerOf[s.source] ?? [s.source]).includes(c.source));
      const last = members.map((c) => new Date(c.last).getTime()).sort((a, b) => b - a)[0];
      return {
        source: s.source,
        last_attempt: new Date(s.last_attempt).toISOString(),
        last_error: s.last_error,
        instruments: members.reduce((sum, c) => sum + c.n, 0),
        last_quote: last ? new Date(last).toISOString() : null,
        providers: members.map((c) => c.source),
      };
    }),
  };
}
