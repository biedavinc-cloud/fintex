// Live market data for the CFD book.
//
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
  const value = {
    apiKey: creds.api_key || null,
    refresh: Math.max(5, Number(creds.refresh_seconds) || DEFAULT_TWELVE_REFRESH_S),
    map,
  };
  configCache = { at: Date.now(), value };
  return value;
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
  const entries = Object.entries(config.map).filter(([desk]) => getInstrument(desk) && !isCrypto(desk));
  if (!entries.length) return [];
  const tickers = [...new Set(entries.map(([, ticker]) => ticker))];
  const url = `${TWELVE}/quote?symbol=${encodeURIComponent(tickers.join(","))}&apikey=${encodeURIComponent(config.apiKey)}`;
  const body = await fetchJson(url, 8000);
  if (body?.status === "error") throw new Error(body.message || "Twelve Data a refusé la requête");
  // One symbol → the quote object itself; several → an object keyed by ticker.
  const byTicker = tickers.length === 1 ? { [tickers[0]]: body } : body;
  const out = [];
  for (const [desk, ticker] of entries) {
    const quote = byTicker?.[ticker];
    if (!quote || quote.status === "error") {
      if (quote?.message) console.error("market_data_symbol", desk, ticker, quote.message);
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
  const jobs = [refreshSource("crypto", fetchCryptoQuotes, force ? 0 : CRYPTO_REFRESH_S)];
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
  const maxAge = quote.source === "twelvedata" ? Math.max(90, config.refresh * 3) : 20;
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
    if (isCrypto(symbol)) {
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
    query("select source, last_attempt, last_error from market_feed_state"),
    twelveConfig(),
    query("select source, count(*)::int as n, max(fetched_at) as last from market_quotes group by source"),
  ]);
  return {
    multiAssetConfigured: Boolean(config.apiKey),
    refreshSeconds: config.refresh,
    sources: states.map((s) => {
      const members = counts.filter((c) => (s.source === "crypto" ? ["binance", "kraken"].includes(c.source) : c.source === s.source));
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
