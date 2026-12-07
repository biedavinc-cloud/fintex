// Bilingual UI (English by default, French available). The source strings in the code are mostly French; dictionary.js maps
// each source string to its English version (EN) and the few English source strings to French (FR).
// Every string rendered through JSX goes through translate() (see jsx-runtime.js), so data-driven labels,
// server messages shown in toasts and static copy are all covered without wrapping each one by hand.
import { EN, FR, TEMPLATES_EN, TEMPLATES_FR } from "@/i18n/dictionary";

export const LANGS = ["en", "fr"];
export const LANG_COOKIE = "fx_lang";

// Server: the request's language (AsyncLocalStorage, set in src/server.js). Browser: read once from the
// cookie at load; switching language reloads the page.
export function getLang() {
  const fromHost = globalThis.__fxGetLang?.();
  return fromHost === "fr" ? "fr" : "en";
}

export const uiLocale = () => (getLang() === "en" ? "en-GB" : "fr-FR");

const compile = (templates) =>
  templates.map(([source, target]) => {
    const parts = source.split("{}").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    return { re: new RegExp(`^${parts.join("(.+?)")}$`, "s"), target };
  });

let compiled = null;
const cache = new Map();

function lookup(core, lang, depth = 0) {
  const dict = lang === "en" ? EN : FR;
  if (Object.prototype.hasOwnProperty.call(dict, core)) return dict[core];
  compiled ??= { en: compile(TEMPLATES_EN), fr: compile(TEMPLATES_FR) };
  for (const { re, target } of compiled[lang]) {
    const match = re.exec(core);
    if (match) {
      // Dynamic parts are translated too when they are known strings (e.g. a server message).
      let i = 1;
      return target.replace(/\{\}/g, () => {
        const part = match[i++] ?? "";
        return (part.length > 2 && depth < 2 && lookup(part.trim(), lang, depth + 1)) || part;
      });
    }
  }
  return null;
}

// Translates one rendered string, keeping its surrounding whitespace. Unknown strings are returned unchanged.
export function translate(text, lang = getLang()) {
  if (typeof text !== "string" || text.length < 2 || !/[A-Za-zÀ-ÿ]/.test(text)) return text;
  const core = text.replace(/\s+/g, " ").trim();
  const key = `${lang}\u0000${core}`;
  let result = cache.get(key);
  if (result === undefined) {
    result = lookup(core, lang);
    if (cache.size > 6000) cache.clear();
    cache.set(key, result);
  }
  if (result === null) return text;
  const lead = /^\s/.test(text) ? " " : "";
  const trail = /\s$/.test(text) ? " " : "";
  return `${lead}${result}${trail}`;
}

export const t = (text) => translate(text);

export function setLanguage(lang) {
  if (!LANGS.includes(lang)) return;
  document.cookie = `${LANG_COOKIE}=${lang}; Path=/; Max-Age=31536000; SameSite=Lax`;
  window.location.reload();
}

export function langFromCookieHeader(header) {
  const match = /(?:^|;\s*)fx_lang=(fr|en)/.exec(header ?? "");
  return match ? match[1] : "en";
}

// Browser: resolve once from the cookie.
if (typeof document !== "undefined" && !globalThis.__fxGetLang) {
  const lang = langFromCookieHeader(document.cookie);
  globalThis.__fxGetLang = () => lang;
}
