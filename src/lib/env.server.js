// Cloudflare bindings and secrets (wrangler.jsonc, `wrangler secret put`, or the Pages project settings).
// Server code only: never import this from a component.
import * as workers from "cloudflare:workers";

// Workers expose `env` as a module import; on Pages (advanced mode) src/server.js also records the env it
// receives with each request, so both runtimes resolve the same bindings.
export const getEnv = () => globalThis.__FINTEX_ENV__ ?? workers.env ?? {};

export function setRuntimeEnv(env) {
  if (env && typeof env === "object") globalThis.__FINTEX_ENV__ = env;
}

export function requireEnv(name) {
  const value = getEnv()?.[name];
  if (!value) throw Object.assign(new Error(`Configuration serveur manquante : ${name}`), { status: 500 });
  return value;
}
