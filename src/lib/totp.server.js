// Time-based one-time passwords (RFC 6238, SHA-1, 6 digits, 30 s) for back-office staff: any authenticator app
// (Google Authenticator, Microsoft Authenticator, 1Password, Authy…). The secret is stored encrypted with
// VAULT_KEY and bound to the user id, so a database leak alone does not give the codes.
import { decryptSecret, encryptSecret } from "@/lib/crypto.server";
import { requireEnv } from "@/lib/env.server";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Encode(bytes) {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(text) {
  const clean = String(text).toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out = [];
  for (const char of clean) {
    value = (value << 5) | ALPHABET.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

export const newTotpSecret = () => base32Encode(crypto.getRandomValues(new Uint8Array(20)));

async function codeAt(secret, counter) {
  const key = await crypto.subtle.importKey("raw", base32Decode(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const message = new Uint8Array(8);
  let rest = counter;
  for (let i = 7; i >= 0; i -= 1) {
    message[i] = rest & 255;
    rest = Math.floor(rest / 256);
  }
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, message));
  const offset = mac[mac.length - 1] & 15;
  const binary = ((mac[offset] & 127) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(binary % 1_000_000).padStart(6, "0");
}

// Accepts the current code and the one just before or after (clock drift). Returns the matched time step,
// so that the caller can refuse a code that was already used.
export async function verifyTotp(secret, code, now = Date.now()) {
  const clean = String(code ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(clean)) return null;
  const step = Math.floor(now / 30_000);
  for (const delta of [0, -1, 1]) {
    if ((await codeAt(secret, step + delta)) === clean) return step + delta;
  }
  return null;
}

export const totpUri = (secret, email) =>
  `otpauth://totp/${encodeURIComponent(`Fintex Capital:${email}`)}?secret=${secret}&issuer=${encodeURIComponent("Fintex Capital")}&algorithm=SHA1&digits=6&period=30`;

const aad = (userId) => `staff-mfa:${userId}`;
export const sealTotp = (userId, secret) => encryptSecret(requireEnv("VAULT_KEY"), secret, aad(userId));
export const openTotp = (userId, sealed) => decryptSecret(requireEnv("VAULT_KEY"), sealed, aad(userId));
