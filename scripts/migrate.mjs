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
const statements = schema
  .split(/;\s*\n/)
  .map((statement) => statement.replace(/^\s*--.*$/gm, "").trim())
  .filter(Boolean);
for (const statement of statements) await sql.query(statement);
console.log(`Schéma appliqué (${statements.length} instructions).`);
