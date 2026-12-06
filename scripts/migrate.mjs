// Applies db/schema.sql to the Neon database in DATABASE_URL (idempotent).
//   DATABASE_URL=postgres://… npm run db:migrate
import { readFileSync } from "node:fs";
import { neon } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL manquant");
  process.exit(1);
}
const sql = neon(url);
const schema = readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8");
// Split on ";" at line ends, except inside dollar-quoted bodies ($fn$ … $fn$) of functions.
const statements = [];
let current = "";
let inDollar = null;
for (const line of schema.split("\n")) {
  const clean = inDollar ? line : line.replace(/^\s*--.*$/, "");
  current += `${clean}\n`;
  for (const match of clean.matchAll(/\$[a-z_]*\$/g)) inDollar = inDollar === match[0] ? null : inDollar ?? match[0];
  if (!inDollar && /;\s*$/.test(clean)) {
    if (current.trim()) statements.push(current.trim().replace(/;$/, ""));
    current = "";
  }
}
if (current.trim()) statements.push(current.trim());
for (const statement of statements) await sql.query(statement);
console.log(`Schéma appliqué (${statements.length} instructions).`);
