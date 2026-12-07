// Builds src/i18n/dictionary.js from src/i18n/translations/{en,fr}-*.json.
//   en-*.json : French source string → English     fr-*.json : English source string → French
// Entries containing "{}" are templates: each {} stands for a dynamic value, matched at runtime.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const dir = new URL("../src/i18n/translations/", import.meta.url);
const norm = (s) => s.replace(/\s+/g, " ").trim();
const load = (prefix) => {
  const exact = {};
  const templates = [];
  for (const file of readdirSync(dir).filter((f) => f.startsWith(`${prefix}-`) && f.endsWith(".json")).sort()) {
    for (const [source, target] of Object.entries(JSON.parse(readFileSync(new URL(file, dir), "utf8")))) {
      const key = norm(source);
      if (!target || key === target) continue;
      if (key.includes("{}")) templates.push([key, target]);
      else exact[key] = target;
    }
  }
  // Longer (more specific) templates first.
  templates.sort((a, b) => b[0].replace(/\{\}/g, "").length - a[0].replace(/\{\}/g, "").length);
  return { exact, templates };
};
const en = load("en");
const fr = load("fr");
writeFileSync(
  new URL("../src/i18n/dictionary.js", import.meta.url),
  `// Generated from src/i18n/translations/*.json by scripts/i18n-build.mjs — do not edit by hand.
export const EN = ${JSON.stringify(en.exact)};
export const FR = ${JSON.stringify(fr.exact)};
export const TEMPLATES_EN = ${JSON.stringify(en.templates)};
export const TEMPLATES_FR = ${JSON.stringify(fr.templates)};
`
);
console.log(`i18n: ${Object.keys(en.exact).length} EN + ${en.templates.length} templates, ${Object.keys(fr.exact).length} FR + ${fr.templates.length} templates`);
