// Cloudflare bindings and secrets (wrangler.jsonc, `wrangler secret put`, or the Pages project settings).
// Server code only: never import this from a component.
import * as workers from "cloudflare:workers";

// Workers expose `env` as a module import; on Pages (advanced mode) src/server.js also records the env it
// receives with each request, so both runtimes resolve the same bindings.
export const getEnv = () => globalThis.__FINTEX_ENV__ ?? workers.env ?? {};

export function setRuntimeEnv(env) {
  if (env && typeof env === "object") globalThis.__FINTEX_ENV__ = env;
}

// R2 bucket for private documents. The binding is expected as FILES, but any R2 binding found is accepted
// (a bucket bound under another name in the dashboard still works).
const isBucket = (value) =>
  value && typeof value === "object" && typeof value.put === "function" && typeof value.get === "function" && typeof value.list === "function";

export function getFilesBucket() {
  const env = getEnv();
  if (isBucket(env.FILES)) return env.FILES;
  return Object.values(env).find(isBucket) ?? null;
}

export const bindingNames = () =>
  Object.entries(getEnv())
    .filter(([, value]) => isBucket(value))
    .map(([name]) => name);

export function requireEnv(name) {
  const value = getEnv()?.[name];
  if (!value) throw Object.assign(new Error(`Configuration serveur manquante : ${name}`), { status: 500 });
  return value;
}
