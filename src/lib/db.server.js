// Neon Postgres over HTTP (@neondatabase/serverless): one round-trip per query, no pool to manage in a Worker.
import { neon } from "@neondatabase/serverless";
import { requireEnv } from "@/lib/env.server";

let cached;

export function sql() {
  const url = requireEnv("DATABASE_URL");
  if (!cached || cached.url !== url) cached = { url, client: neon(url) };
  return cached.client;
}

// Parameterized query: query("select * from t where id = $1", [id]) → rows.
export const query = (text, params = []) => sql().query(text, params);

export async function queryOne(text, params = []) {
  const rows = await query(text, params);
  return rows[0] ?? null;
}

export async function audit(actor, action, target, meta = {}) {
  try {
    await query("insert into audit_log (actor_id, actor_email, action, target, meta) values ($1, $2, $3, $4, $5)", [
      actor?.id ?? null,
      actor?.email ?? null,
      action,
      target ?? null,
      JSON.stringify(meta),
    ]);
  } catch (error) {
    console.error("audit_log", error);
  }
}
