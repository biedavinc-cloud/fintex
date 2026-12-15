// Phone numbers are stored in international E.164 form (+971501234567). A number typed without its
// international prefix is read with the country of residence (050 123 4567 in the UAE → +971501234567);
// a number with a prefix may belong to another country (expatriates keep their home number).
import { parsePhoneNumberFromString } from "libphonenumber-js/max";
import { COUNTRY_CODES } from "@/lib/country-codes";

export const PHONE_INVALID = "Numéro de téléphone invalide : indiquez-le au format international, par exemple +971 50 123 4567.";

export function normalizePhone(raw, country) {
  const typed = String(raw ?? "").trim();
  if (!typed) return { ok: false, empty: true, message: "Indiquez votre numéro de téléphone." };
  const cleaned = typed.replace(/^00/, "+").replace(/[^\d+]/g, "").replace(/(?!^)\+/g, "");
  const region = COUNTRY_CODES[country] || undefined;
  const parsed = parsePhoneNumberFromString(cleaned, cleaned.startsWith("+") ? undefined : region);
  if (!parsed || !parsed.isValid()) {
    const hint = !cleaned.startsWith("+") && !region ? " Ajoutez l'indicatif du pays (+…)." : "";
    return { ok: false, message: `${PHONE_INVALID}${hint}` };
  }
  return {
    ok: true,
    e164: parsed.number,
    display: parsed.formatInternational(),
    country: parsed.country ?? "",
    matchesResidence: Boolean(region && parsed.country === region),
  };
}

// Display form of a stored number (+971 50 123 4567); anything unparsable is shown as stored.
export function formatPhone(value) {
  const parsed = parsePhoneNumberFromString(String(value ?? ""));
  return parsed?.isValid() ? parsed.formatInternational() : String(value ?? "");
}
