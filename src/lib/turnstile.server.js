// Cloudflare Turnstile (bot protection on sign-in, sign-up, password reset and sign-in links).
// Enabled once both TURNSTILE_SITE_KEY (public) and TURNSTILE_SECRET (secret) are set on the Pages project;
// until then the forms work without it. Every token is checked server-side with Siteverify: success, the
// expected action, and a frontend hostname from TURNSTILE_HOSTNAMES (or APP_URL). Fails closed.
import { getEnv } from "@/lib/env.server";

export function turnstileSiteKey() {
  const env = getEnv();
  return env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET ? env.TURNSTILE_SITE_KEY : null;
}

function expectedHostnames() {
  const env = getEnv();
  const list = String(env.TURNSTILE_HOSTNAMES ?? "")
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
  if (list.length) return new Set(list);
  try {
    const host = new URL(env.APP_URL).hostname.toLowerCase();
    return new Set([host, `www.${host}`]);
  } catch {
    return new Set();
  }
}

const refuse = () =>
  Object.assign(new Error("Vérification anti-robot échouée. Réessayez."), { status: 403, code: "TURNSTILE_FAILED" });

export async function assertHuman(token, action, request) {
  if (!turnstileSiteKey()) return true;
  const hostnames = expectedHostnames();
  if (typeof token !== "string" || !token || token.length > 2048 || !hostnames.size) throw refuse();
  let result;
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({
        secret: getEnv().TURNSTILE_SECRET,
        response: token,
        remoteip: request?.headers?.get("cf-connecting-ip") ?? "",
      }),
    });
    if (!response.ok) throw new Error(`siteverify ${response.status}`);
    result = await response.json();
  } catch (error) {
    console.error("turnstile_siteverify", error?.message ?? error);
    throw refuse();
  }
  // Cloudflare's published test secrets (local development) return no action: only there is it not compared.
  const testSecret = /^[123]x0+AA$/.test(String(getEnv().TURNSTILE_SECRET ?? ""));
  if (!result.success || (result.action !== action && !(testSecret && result.action == null)) || !hostnames.has(String(result.hostname ?? "").toLowerCase())) {
    console.error("turnstile_rejected", action, (result["error-codes"] ?? []).join(","), result.action, result.hostname);
    throw refuse();
  }
  return true;
}
