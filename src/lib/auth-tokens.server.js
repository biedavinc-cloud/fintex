// One-time codes and links (email verification, password reset, staff invitation), stored hashed.
import { query, queryOne } from "@/lib/db.server";
import { randomCode, randomToken, safeEqual, sha256 } from "@/lib/crypto.server";

const MAX_ATTEMPTS = 5;

// Link token "<id>.<secret>": the id finds the row, the secret is compared by hash.
export async function issueLinkToken(userId, purpose, hours) {
  await query("update auth_codes set used_at = now() where user_id = $1 and purpose = $2 and used_at is null", [userId, purpose]);
  const secret = randomToken(32);
  const row = await queryOne(
    "insert into auth_codes (user_id, purpose, code_hash, expires_at) values ($1, $2, $3, now() + make_interval(secs => $4::float8 * 3600)) returning id",
    [userId, purpose, await sha256(secret), hours]
  );
  return `${row.id}.${secret}`;
}

export async function consumeLinkToken(token, purposes) {
  const [id, secret] = String(token ?? "").split(".");
  if (!id || !secret || id.length > 64 || secret.length > 128) return null;
  const row = await queryOne(
    "select * from auth_codes where id = $1 and used_at is null and expires_at > now() and purpose = any($2::text[])",
    [id, purposes]
  );
  if (!row || !safeEqual(row.code_hash, await sha256(secret))) return null;
  const used = await queryOne("update auth_codes set used_at = now() where id = $1 and used_at is null returning user_id, purpose", [id]);
  return used;
}

// Six-digit code sent by email (verify_email).
export async function issueCode(userId, purpose, minutes = 15) {
  await query("update auth_codes set used_at = now() where user_id = $1 and purpose = $2 and used_at is null", [userId, purpose]);
  const code = randomCode(6);
  await query(
    "insert into auth_codes (user_id, purpose, code_hash, expires_at) values ($1, $2, $3, now() + make_interval(mins => $4))",
    [userId, purpose, await sha256(`${userId}:${code}`), minutes]
  );
  return code;
}

export async function consumeCode(userId, purpose, code) {
  const row = await queryOne(
    `select * from auth_codes where user_id = $1 and purpose = $2 and used_at is null and expires_at > now()
      order by created_at desc limit 1`,
    [userId, purpose]
  );
  if (!row || row.attempts >= MAX_ATTEMPTS) return false;
  if (!safeEqual(row.code_hash, await sha256(`${userId}:${String(code).trim()}`))) {
    await query("update auth_codes set attempts = attempts + 1 where id = $1", [row.id]);
    return false;
  }
  const used = await queryOne("update auth_codes set used_at = now() where id = $1 and used_at is null returning id", [row.id]);
  return Boolean(used);
}
