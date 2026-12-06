// Cloudflare Worker bindings and secrets (wrangler.jsonc + `wrangler secret put`).
// Server code only: never import this from a component.
import { env } from "cloudflare:workers";

export const getEnv = () => env;

export function requireEnv(name) {
  const value = env?.[name];
  if (!value) throw Object.assign(new Error(`Configuration serveur manquante : ${name}`), { status: 500 });
  return value;
}
