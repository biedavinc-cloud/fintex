// Sessions: an opaque random token in an HttpOnly cookie, stored hashed in `sessions` (revocable server-side).
import { query, queryOne } from "@/lib/db.server";
import { randomToken, sha256 } from "@/lib/crypto.server";
import { toUser } from "@/lib/entities.server";

export const SESSION_COOKIE = "fx_session";
export const SESSION_DAYS = 30;

export function readCookie(request, name) {
  const header = request?.headers?.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) return decodeURIComponent(part.slice(index + 1).trim());
  }
  return null;
}

export function sessionCookieOptions(request) {
  const secure = request ? new URL(request.url).protocol === "https:" : true;
  return { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: SESSION_DAYS * 24 * 3600 };
}

// Back-office staff sessions are short (12 h) and only become staff sessions once the authenticator code has
// been checked (sessions.mfa_at): until then the user is "staff_pending_mfa" and every admin check fails.
export const STAFF_SESSION_HOURS = 12;
export const PENDING_MFA = "staff_pending_mfa";

export async function createSession(userId, request, { remember = true } = {}) {
  const token = randomToken(32);
  const staff = await queryOne("select role from app_users where id = $1", [userId]);
  const hours = staff?.role === "admin" ? STAFF_SESSION_HOURS : remember ? SESSION_DAYS * 24 : 24;
  await query(
    "insert into sessions (token_hash, user_id, expires_at, ip, user_agent) values ($1, $2, now() + make_interval(hours => $3), $4, $5)",
    [
      await sha256(token),
      userId,
      hours,
      request?.headers?.get("cf-connecting-ip") ?? null,
      (request?.headers?.get("user-agent") ?? "").slice(0, 300),
    ]
  );
  await query("update app_users set last_login_at = now() where id = $1", [userId]);
  return token;
}

export async function destroySession(token) {
  if (token) await query("delete from sessions where token_hash = $1", [await sha256(token)]);
}

export async function destroyUserSessions(userId, exceptToken = null) {
  if (exceptToken) {
    await query("delete from sessions where user_id = $1 and token_hash <> $2", [userId, await sha256(exceptToken)]);
  } else {
    await query("delete from sessions where user_id = $1", [userId]);
  }
}

// One lookup per request, shared by every middleware and handler that asks.
const perRequest = new WeakMap();

export function getSessionUser(request) {
  if (!request) return Promise.resolve(null);
  if (!perRequest.has(request)) perRequest.set(request, lookup(request));
  return perRequest.get(request);
}

async function lookup(request) {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token || token.length > 200) return null;
  const row = await queryOne(
    `select u.*, s.mfa_at as session_mfa_at from sessions s join app_users u on u.id = s.user_id
      where s.token_hash = $1 and s.expires_at > now() and u.disabled = false`,
    [await sha256(token)]
  );
  const clean = toUser(row);
  if (!clean) return null;
  const mfaAt = row.session_mfa_at;
  // Strict back-office isolation: a staff account without a verified second factor in this session is not an
  // administrator anywhere (entity rules, server functions, routes all test role === "admin").
  if (clean.role === "admin" && !mfaAt) return { ...clean, role: PENDING_MFA, mfa_pending: true };
  // Trader presence for the CRM (online / offline), written at most once a minute.
  if (row.role === "user") {
    await import("@/lib/crm.server").then(({ touchPresence }) => touchPresence(row)).catch(() => null);
  }
  return clean;
}

// Marks the current session as verified with the second factor.
export async function markSessionMfa(request) {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return false;
  await query("update sessions set mfa_at = now() where token_hash = $1", [await sha256(token)]);
  perRequest.delete(request);
  return true;
}

// Public shape of the signed-in user sent to the browser.
export const publicUser = (user) => {
  if (!user) return null;
  const { password_hash: _ignored, ...rest } = user;
  return rest;
};

// Rate limiting by key (email or IP): `limit` attempts per `minutes`.
export async function tooManyAttempts(key, limit, minutes) {
  const row = await queryOne(
    "select count(*)::int as n from login_attempts where key = $1 and created_at > now() - make_interval(mins => $2)",
    [key, minutes]
  );
  return (row?.n ?? 0) >= limit;
}

export async function recordAttempt(key) {
  await query("insert into login_attempts (key) values ($1)", [key]);
}

export async function clearAttempts(key) {
  await query("delete from login_attempts where key = $1", [key]);
}
