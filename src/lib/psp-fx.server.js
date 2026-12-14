// Converts a USD deposit into the currency a hosted checkout settles in. USD is 1:1; XAF / XOF use the fixed
// EUR peg (655.957) and the live EUR/USD quote; ZAR, MXN, JPY, CAD, CHF use the live USD quote; any other
// currency needs the rate entered by the desk in the PSP vault (units per USD). Rates are rounded up so the
// client never pays less than the USD amount credited.
import { queryOne } from "@/lib/db.server";

const PEG_EUR = { XAF: 655.957, XOF: 655.957 };
const USD_PAIRS = { ZAR: "USD/ZAR", MXN: "USD/MXN", JPY: "USD/JPY", CAD: "USD/CAD", CHF: "USD/CHF" };
const INVERSE = { EUR: "EUR/USD", GBP: "GBP/USD", AUD: "AUD/USD", NZD: "NZD/USD" };

async function mid(symbol) {
  const row = await queryOne("select mid from market_quotes where symbol = $1 and fetched_at > now() - interval '1 day'", [symbol]);
  const value = Number(row?.mid);
  if (!Number.isFinite(value) || value <= 0) throw new Error("Taux de conversion indisponible. Réessayez dans un instant.");
  return value;
}

export async function usdRate(currency, deskRate = null) {
  const code = String(currency || "USD").toUpperCase();
  if (code === "USD") return 1;
  if (PEG_EUR[code]) return PEG_EUR[code] / (await mid("EUR/USD"));
  if (USD_PAIRS[code]) return mid(USD_PAIRS[code]);
  if (INVERSE[code]) return 1 / (await mid(INVERSE[code]));
  if (deskRate && deskRate > 0) return deskRate;
  throw new Error(`Taux USD/${code} non renseigné dans le coffre-fort du PSP.`);
}

export async function localAmount(usdAmount, currency, deskRate = null, { integer = false } = {}) {
  const code = String(currency || "USD").toUpperCase();
  const rate = await usdRate(code, deskRate);
  const raw = Number(usdAmount) * rate;
  const amount = integer ? Math.ceil(raw) : Math.ceil(raw * 100) / 100;
  return { amount, currency: code, rate: Math.round(rate * 10000) / 10000 };
}
