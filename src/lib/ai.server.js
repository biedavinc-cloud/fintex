// AI market analyst (Google Gemini). Every analysis is computed from real data: the instrument's latest candles
// from the platform's own market feed, the indicators computed here from those candles (SMA, EMA, RSI, MACD,
// ATR, recent highs / lows), and the live quote. Gemini receives those numbers and returns a structured view
// (bias, confidence, levels, scenarios). The API key and model are set by the super admin (back-office > IA),
// the key is stored encrypted in the vault. Nothing is generated when Gemini is not connected.
import { getInstrument } from "@/lib/instruments";
import { getCandles, getStoredQuotes } from "@/lib/market-data.server";
import { query, queryOne } from "@/lib/db.server";

const API = "https://generativelanguage.googleapis.com/v1beta";

export async function aiConfig() {
  const { getPspCredentials } = await import("@/lib/vault.server");
  const creds = await getPspCredentials("gemini").catch(() => ({}));
  return { apiKey: creds.api_key ?? "", model: creds.model ?? "" };
}

// Models the key can use for text generation, most capable first ("pro" before "flash", newest version first).
export async function listGeminiModels(apiKey) {
  const response = await fetch(`${API}/models?pageSize=200`, { headers: { "x-goog-api-key": apiKey }, signal: AbortSignal.timeout(10000) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body?.error?.message ?? `Google a refusé la clé (HTTP ${response.status}).`);
  const version = (name) => Number((/gemini-(\d+(?:\.\d+)?)/.exec(name) ?? [])[1] ?? 0);
  const rank = (name) => (/pro|argon|ultra/.test(name) ? 2 : /flash(?!-lite)/.test(name) ? 1 : 0);
  return (body.models ?? [])
    .filter((model) => (model.supportedGenerationMethods ?? []).includes("generateContent") && /gemini/.test(model.name) && !/image|tts|embedding|live|audio|robotics/.test(model.name))
    .map((model) => ({ id: model.name.replace(/^models\//, ""), label: model.displayName ?? model.name, description: model.description ?? "" }))
    .sort((a, b) => rank(b.id) - rank(a.id) || version(b.id) - version(a.id) || a.id.localeCompare(b.id));
}

// ---- Indicators (computed from the real candles) ------------------------------------------------------

const sma = (values, period) => (values.length >= period ? values.slice(-period).reduce((sum, value) => sum + value, 0) / period : null);
function emaSeries(values, period) {
  if (values.length < period) return [];
  const k = 2 / (period + 1);
  let ema = values.slice(0, period).reduce((sum, value) => sum + value, 0) / period;
  const out = [ema];
  for (const value of values.slice(period)) {
    ema = value * k + ema * (1 - k);
    out.push(ema);
  }
  return out;
}
function rsi(values, period = 14) {
  if (values.length <= period) return null;
  let gain = 0;
  let loss = 0;
  for (let index = 1; index <= period; index += 1) {
    const change = values[index] - values[index - 1];
    if (change >= 0) gain += change;
    else loss -= change;
  }
  gain /= period;
  loss /= period;
  for (let index = period + 1; index < values.length; index += 1) {
    const change = values[index] - values[index - 1];
    gain = (gain * (period - 1) + Math.max(change, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-change, 0)) / period;
  }
  return loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
}
function atr(candles, period = 14) {
  if (candles.length <= period) return null;
  const ranges = candles.slice(1).map((candle, index) => {
    const previous = candles[index].c;
    return Math.max(candle.h - candle.l, Math.abs(candle.h - previous), Math.abs(candle.l - previous));
  });
  return ranges.slice(-period).reduce((sum, value) => sum + value, 0) / period;
}

export function indicators(candles) {
  const closes = candles.map((candle) => Number(candle.c));
  const last = closes[closes.length - 1];
  const ema12 = emaSeries(closes, 12);
  const ema26 = emaSeries(closes, 26);
  const macdLine = ema26.map((value, index) => ema12[index + 14] - value).filter(Number.isFinite);
  const signal = emaSeries(macdLine, 9);
  const window = candles.slice(-50);
  return {
    last,
    sma20: sma(closes, 20),
    sma50: sma(closes, 50),
    ema20: emaSeries(closes, 20).at(-1) ?? null,
    rsi14: rsi(closes, 14),
    macd: macdLine.at(-1) ?? null,
    macd_signal: signal.at(-1) ?? null,
    atr14: atr(candles, 14),
    high_50: Math.max(...window.map((candle) => Number(candle.h))),
    low_50: Math.min(...window.map((candle) => Number(candle.l))),
    change_pct_20: closes.length > 20 ? ((last - closes[closes.length - 21]) / closes[closes.length - 21]) * 100 : null,
  };
}

const round = (value, digits) => (value == null || !Number.isFinite(value) ? null : Number(value.toFixed(digits)));

const SCHEMA = {
  type: "OBJECT",
  properties: {
    bias: { type: "STRING", enum: ["bullish", "bearish", "neutral"] },
    confidence: { type: "INTEGER" },
    summary: { type: "STRING" },
    trend: { type: "STRING" },
    momentum: { type: "STRING" },
    support: { type: "ARRAY", items: { type: "NUMBER" } },
    resistance: { type: "ARRAY", items: { type: "NUMBER" } },
    scenarios: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          probability: { type: "INTEGER" },
          trigger: { type: "STRING" },
          target: { type: "NUMBER" },
          invalidation: { type: "NUMBER" },
        },
        required: ["name", "probability", "trigger"],
      },
    },
    trade_idea: {
      type: "OBJECT",
      properties: { side: { type: "STRING", enum: ["buy", "sell", "wait"] }, entry: { type: "NUMBER" }, stop_loss: { type: "NUMBER" }, take_profit: { type: "NUMBER" }, rationale: { type: "STRING" } },
      required: ["side", "rationale"],
    },
    risks: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: ["bias", "confidence", "summary", "support", "resistance", "scenarios", "trade_idea", "risks"],
};

// Gemini 3 / 4 take a thinking level; 2.x models a thinking budget. Low thinking keeps analyses fast.
function generationConfig(model) {
  const config = { responseMimeType: "application/json", responseSchema: SCHEMA, maxOutputTokens: 8192 };
  if (/gemini-(3|4)/.test(model)) config.thinkingConfig = { thinkingLevel: "low" };
  else if (/gemini-2\.5/.test(model)) config.thinkingConfig = { thinkingBudget: 1024 };
  return config;
}

export async function callGemini(apiKey, model, prompt) {
  const response = await fetch(`${API}/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: generationConfig(model) }),
    signal: AbortSignal.timeout(90000),
  });
  const body = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, body };
}

async function generateWithFallback(apiKey, model, prompt) {
  const tried = [];
  let candidates = [model];
  for (let index = 0; index < candidates.length && tried.length < 4; index += 1) {
    const current = candidates[index];
    tried.push(current);
    const result = await callGemini(apiKey, current, prompt);
    if (result.ok) return { body: result.body, usedModel: current };
    console.error("gemini_error", current, result.status, result.body?.error?.message ?? "");
    const unavailable = [403, 404].includes(result.status) || result.body?.error?.status === "NOT_FOUND" || result.status === 429;
    if (!unavailable) {
      throw Object.assign(new Error(`Gemini indisponible (${result.body?.error?.status ?? result.status}). Réessayez dans un instant.`), { status: 502 });
    }
    if (index === 0) {
      const models = await listGeminiModels(apiKey).catch(() => []);
      candidates = [current, ...models.map((item) => item.id).filter((id) => id !== current)];
    }
  }
  throw Object.assign(new Error("Aucun modèle Gemini n'est accessible avec cette clé : vérifiez la clé et la facturation dans Google AI Studio."), { status: 502 });
}

// One analysis (cached 10 minutes per instrument, timeframe and language: same data, same answer).
export async function analyzeMarket({ symbol, timeframe, lang = "en", userId }) {
  const instrument = getInstrument(symbol);
  if (!instrument) throw Object.assign(new Error("Instrument inconnu"), { status: 400 });
  const { apiKey, model } = await aiConfig();
  if (!apiKey || !model) throw Object.assign(new Error("L'analyste IA n'est pas encore activé par le desk."), { status: 503, code: "ai_not_configured" });

  const cacheKey = `${symbol}|${timeframe}|${lang}|${model}`;
  const cached = await queryOne(
    "select data from records where entity = 'AiAnalysis' and data->>'key' = $1 and created_date > now() - interval '10 minutes' order by created_date desc limit 1",
    [cacheKey]
  );
  if (cached) return { ...cached.data, cached: true };

  const recent = await queryOne(
    "select count(*)::int as n from records where entity = 'AiAnalysis' and created_by_id = $1 and created_date > now() - interval '1 hour'",
    [userId]
  );
  if ((recent?.n ?? 0) >= 20) throw Object.assign(new Error("Limite de 20 analyses par heure atteinte : réessayez plus tard."), { status: 429 });

  const candles = (await getCandles(symbol, timeframe, { count: 120 })).filter((candle) => Number.isFinite(Number(candle.c)));
  if (candles.length < 30) throw Object.assign(new Error("Historique de prix insuffisant pour analyser cet instrument maintenant."), { status: 409 });
  const quotes = await getStoredQuotes([symbol]).catch(() => ({}));
  const quote = quotes?.[symbol] ?? null;
  const digits = instrument.digits ?? 5;
  const ind = indicators(candles);
  const snapshot = Object.fromEntries(Object.entries(ind).map(([key, value]) => [key, round(value, key.includes("pct") || key.startsWith("rsi") || key.startsWith("macd") ? 4 : digits)]));
  const lastCandles = candles.slice(-40).map((candle) => [new Date(candle.t).toISOString().slice(0, 16), round(+candle.o, digits), round(+candle.h, digits), round(+candle.l, digits), round(+candle.c, digits)]);

  const prompt = [
    `You are a senior market analyst at a regulated CFD broker. Analyse ${instrument.symbol} (${instrument.name ?? instrument.symbol}, asset class ${instrument.assetClass ?? instrument.class ?? ""}) on the ${timeframe} timeframe.`,
    `Use ONLY the data below (real market data from the platform feed). Do not invent news or prices. Price levels must be consistent with the data (current price ${snapshot.last}).`,
    `Live quote: ${quote ? JSON.stringify({ bid: quote.bid ?? quote.price, ask: quote.ask ?? quote.price, at: quote.at ?? quote.updated_at ?? null }) : "n/a"}.`,
    `Indicators: ${JSON.stringify(snapshot)}.`,
    `Last 40 candles [time UTC, open, high, low, close]: ${JSON.stringify(lastCandles)}.`,
    `Return: bias, confidence 0-100 (be honest, lower it when signals conflict), a 2-3 sentence summary, trend and momentum descriptions, 1-3 support and resistance levels, 2-3 scenarios with probabilities summing to about 100 (trigger, target, invalidation), a trade idea (side buy/sell/wait with entry, stop_loss, take_profit and rationale; use "wait" when there is no clear edge; stop distance at least 1x ATR), and 2-4 key risks.`,
    `Write all text in ${lang === "fr" ? "French" : "English"}. This is analysis, not investment advice.`,
  ].join("\n");

  // The configured model first; if Google refuses it for this key (e.g. a model reserved to the paid tier),
  // the next most capable models the key can use.
  const { body, usedModel } = await generateWithFallback(apiKey, model, prompt);
  const text = body?.candidates?.[0]?.content?.parts?.filter((part) => !part.thought).map((part) => part.text ?? "").join("") ?? "";
  let analysis;
  try {
    analysis = JSON.parse(text);
  } catch {
    throw Object.assign(new Error("Réponse de l'IA illisible : relancez l'analyse."), { status: 502 });
  }
  analysis.confidence = Math.max(0, Math.min(100, Math.round(Number(analysis.confidence) || 0)));

  const result = {
    key: cacheKey,
    symbol: instrument.symbol,
    timeframe,
    lang,
    model: usedModel,
    generated_at: new Date().toISOString(),
    data_as_of: new Date(candles.at(-1).t).toISOString(),
    indicators: snapshot,
    analysis,
    usage: body.usageMetadata ?? null,
  };
  await query("insert into records (entity, created_by_id, data) values ('AiAnalysis', $1, $2::jsonb)", [userId, JSON.stringify(result)]);
  return result;
}
