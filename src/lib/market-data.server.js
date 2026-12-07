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

export const CRYPTO_REFRESH_S = 3;
const DEFAULT_TWELVE_REFRESH_S = 20;

const BINANCE_SYMBOLS = { "BTC/USD": "BTCUSDT", "ETH/USD": "ETHUSDT", "SOL/USD": "SOLUSDT", "XRP/USD": "XRPUSDT" };
// Kraken public market data: fallback when Binance refuses the edge location (HTTP 403/451 in some regions).
// Response keys are Kraken's internal pair names (XXBTZUSD…) or the requested altname (SOLUSD).
const KRAKEN_PAIRS = {
  "BTC/USD": ["XBTUSD", "XXBTZUSD"],
  "ETH/USD": ["ETHUSD", "XETHZUSD"],
  "SOL/USD": ["SOLUSD", "SOLUSD"],
  "XRP/USD": ["XRPUSD", "XXRPZUSD"],
};
// Spot FX majors traded on Kraken (real bid/ask, no key): live 24/5 without spending Twelve Data credits.
const KRAKEN_FX = {
  "EUR/USD": ["EURUSD", "ZEURZUSD"],
  "GBP/USD": ["GBPUSD", "ZGBPZUSD"],
  "EUR/GBP": ["EURGBP", "EURGBP"],
  "AUD/USD": ["AUDUSD", "AUDUSD"],
};
export const FX_REFRESH_S = 5;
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
  "DE40.c": "DAX",
  "XAU/USD": "XAU/USD",
  "XAG/USD": "XAG/USD",
  "XPT/USD": "XPT/USD",
  "XPD/USD": "XPD/USD",
  "USOIL.c": "WTI/USD",
  "UKOIL.c": "XBR/USD",
  XNGUSD: "NG/USD",
};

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
    throw new Error(`Réponse illisible (HTTP ${response.status})`);
  }
  if (!response.ok) throw new Error(body?.msg || body?.message || `HTTP ${response.status}`);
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
  const apiKey = creds.api_key || null;
  const requested = Math.max(5, Number(creds.refresh_seconds) || DEFAULT_TWELVE_REFRESH_S);
  const plan = apiKey ? await twelvePlan(apiKey) : null;
  const meta = apiKey ? await readTwelveMeta() : { blocked: [] };
  const tickers = [
    ...new Set(Object.entries(map).filter(([desk]) => getInstrument(desk) && !isCrypto(desk) && !KRAKEN_FX[desk]).map(([, t]) => t)),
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
  const value = { apiKey, requested, refresh, cycle, batch, plan, map, blocked: meta.blocked, available };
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

// Crypto quotes: Binance first, Kraken when Binance is unavailable from this location.
async function fetchCryptoQuotes() {
  try {
    const quotes = await fetchBinanceQuotes();
    if (quotes.length) return quotes;
  } catch (error) {
    console.warn("market_data_binance", error?.message ?? error);
  }
  return fetchKrakenQuotes();
}

async function fetchTwelveQuotes(config) {
  if (!config.available.length) return [];
  const meta = await readTwelveMeta();
  const start = meta.cursor % config.available.length;
  const tickers = [...config.available.slice(start), ...config.available.slice(0, start)].slice(0, config.batch);
  const entries = Object.entries(config.map).filter(
    ([desk, ticker]) => getInstrument(desk) && !isCrypto(desk) && !KRAKEN_FX[desk] && tickers.includes(ticker)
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

async function claim(source, seconds) {
  const row = await queryOne(
    `insert into market_feed_state (source, last_attempt) values ($1, now())
     on conflict (source) do update set last_attempt = now()
       where market_feed_state.last_attempt < now() - make_interval(secs => $2)
     returning source`,
    [source, seconds]
  );
  return Boolean(row);
}

async function store(quotes) {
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

async function refreshSource(source, fetcher, seconds) {
  if (!(await claim(source, seconds))) return false;
  try {
    await store(await fetcher());
    await query("update market_feed_state set last_error = null where source = $1", [source]);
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
  const jobs = [
    refreshSource("crypto", fetchCryptoQuotes, force ? 0 : CRYPTO_REFRESH_S),
    refreshSource("fx", fetchKrakenFxQuotes, force ? 0 : FX_REFRESH_S),
  ];
  if (config.apiKey) jobs.push(refreshSource("twelvedata", () => fetchTwelveQuotes(config), force ? 0 : config.refresh));
  await Promise.all(jobs);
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
export async function getMarketSnapshot() {
  await refreshMarketData();
  const quotes = await readQuotes();
  const config = await twelveConfig();
  const out = {};
  for (const inst of INSTRUMENTS) {
    const quote = quotes[inst.symbol];
    out[inst.symbol] = quote ? { ...quote, tradable: isTradable(quote, config) } : null;
  }
  return { quotes: out, feed: { crypto: true, multiAsset: Boolean(config.apiKey) } };
}

// A quote can be traded on if its market is open and it is recent for its source.
function isTradable(quote, config) {
  if (!quote || !quote.market_open) return false;
  const maxAge = quote.source === "twelvedata" ? Math.max(90, config.cycle * 1.5) : 30;
  return quote.age <= maxAge;
}

export class MarketClosedError extends Error {
  constructor(symbol, reason) {
    super(reason === "closed" ? `Le marché de ${symbol} est fermé.` : `Cotation indisponible pour ${symbol}. Réessayez dans un instant.`);
    this.status = 409;
  }
}

// The execution quote for one instrument: refreshed if needed, refused when the market is closed or the
// feed is stale. Never falls back to a reference or simulated price.
export async function getLiveQuote(symbol) {
  if (!getInstrument(symbol)) throw new Error("Instrument inconnu");
  await refreshMarketData();
  const config = await twelveConfig();
  const quote = (await readQuotes([symbol]))[symbol];
  if (!quote) throw new MarketClosedError(symbol, "stale");
  if (!quote.market_open) throw new MarketClosedError(symbol, "closed");
  if (!isTradable(quote, config)) throw new MarketClosedError(symbol, "stale");
  return quote;
}

// Last stored quotes without refreshing or freshness checks (risk sweep valuation of closed markets).
export const getStoredQuotes = readQuotes;

// ---- candles --------------------------------------------------------------------------------------

const TIMEFRAMES = {
  M1: { binance: "1m", kraken: 1, twelve: "1min", ttl: 60 },
  M5: { binance: "5m", kraken: 5, twelve: "5min", ttl: 120 },
  M15: { binance: "15m", kraken: 15, twelve: "15min", ttl: 300 },
  H1: { binance: "1h", kraken: 60, twelve: "1h", ttl: 600 },
  H4: { binance: "4h", kraken: 240, twelve: "4h", ttl: 1800 },
  D1: { binance: "1d", kraken: 1440, twelve: "1day", ttl: 3600 },
};

export async function getCandles(symbol, timeframe, count = 72) {
  const tf = TIMEFRAMES[timeframe];
  if (!getInstrument(symbol) || !tf) throw Object.assign(new Error("Paramètres invalides"), { status: 400 });

  const cached = await queryOne("select candles, fetched_at from market_candles where symbol = $1 and timeframe = $2", [symbol, timeframe]);
  if (cached && (Date.now() - new Date(cached.fetched_at).getTime()) / 1000 < tf.ttl) return cached.candles;

  let candles = null;
  try {
    if (KRAKEN_FX[symbol]) {
      const [alt, key] = KRAKEN_FX[symbol];
      const body = await fetchJson(`${KRAKEN}/OHLC?pair=${alt}&interval=${tf.kraken}`);
      if (body?.error?.length) throw new Error(body.error.join(", "));
      candles = (body.result?.[key] ?? body.result?.[alt] ?? [])
        .slice(-count)
        .map((r) => ({ t: Number(r[0]) * 1000, o: Number(r[1]), h: Number(r[2]), l: Number(r[3]), c: Number(r[4]), v: Number(r[6]) }));
    } else if (isCrypto(symbol)) {
      try {
        const rows = await fetchJson(`${BINANCE}/klines?symbol=${BINANCE_SYMBOLS[symbol]}&interval=${tf.binance}&limit=${count}`);
        candles = rows.map((r) => ({ t: Number(r[0]), o: Number(r[1]), h: Number(r[2]), l: Number(r[3]), c: Number(r[4]), v: Number(r[5]) }));
      } catch {
        const body = await fetchJson(`${KRAKEN}/OHLC?pair=${KRAKEN_PAIRS[symbol][0]}&interval=${tf.kraken}`);
        if (body?.error?.length) throw new Error(body.error.join(", "));
        candles = (krakenRow(body.result, symbol) ?? [])
          .slice(-count)
          .map((r) => ({ t: Number(r[0]) * 1000, o: Number(r[1]), h: Number(r[2]), l: Number(r[3]), c: Number(r[4]), v: Number(r[6]) }));
      }
    } else {
      const config = await twelveConfig();
      if (config.apiKey && config.map[symbol]) {
        const url = `${TWELVE}/time_series?symbol=${encodeURIComponent(config.map[symbol])}&interval=${tf.twelve}&outputsize=${count}&timezone=UTC&apikey=${encodeURIComponent(config.apiKey)}`;
        const body = await fetchJson(url, 8000);
        if (body?.status === "error") throw new Error(body.message);
        candles = (body.values ?? [])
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
    }
  } catch (error) {
    console.error("market_candles", symbol, timeframe, error?.message ?? error);
  }

  if (candles?.length) {
    await query(
      `insert into market_candles (symbol, timeframe, candles, fetched_at) values ($1, $2, $3::jsonb, now())
       on conflict (symbol, timeframe) do update set candles = excluded.candles, fetched_at = now()`,
      [symbol, timeframe, JSON.stringify(candles)]
    );
    return candles;
  }
  return cached?.candles ?? [];
}

// Feed health for the back-office.
export async function marketFeedStatus() {
  const [states, config, counts] = await Promise.all([
    query("select source, last_attempt, last_error from market_feed_state where source <> 'twelvedata_meta'"),
    twelveConfig(),
    query("select source, count(*)::int as n, max(fetched_at) as last from market_quotes group by source"),
  ]);
  return {
    multiAssetConfigured: Boolean(config.apiKey),
    refreshSeconds: config.refresh,
    requestedSeconds: config.requested,
    cycleSeconds: config.cycle,
    batch: config.batch,
    plan: config.plan,
    unavailable: Object.entries(config.map)
      .filter(([desk, ticker]) => getInstrument(desk) && config.blocked?.includes(ticker))
      .map(([desk]) => desk),
    sources: states.map((s) => {
      const members = counts.filter((c) =>
        s.source === "crypto" ? ["binance", "kraken"].includes(c.source) : s.source === "fx" ? c.source === "kraken_fx" : c.source === s.source
      );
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
