// WebCrypto helpers (Workers runtime): password hashing, tokens, AES-GCM vault encryption.
const encoder = new TextEncoder();

export const toB64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
export const fromB64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
export const toB64Url = (bytes) => toB64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export function randomToken(size = 32) {
  return toB64Url(crypto.getRandomValues(new Uint8Array(size)));
}

export function randomCode(digits = 6) {
  const values = crypto.getRandomValues(new Uint32Array(1));
  return String(values[0] % 10 ** digits).padStart(digits, "0");
}

export async function sha256(text) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Constant-time comparison of two strings of equal length.
export function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// PBKDF2-SHA256. 100 000 iterations is the Workers runtime ceiling.
const PBKDF2_ITERATIONS = 100000;

async function pbkdf2(password, salt, iterations) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toB64(salt)}$${toB64(hash)}`;
}

export async function verifyPassword(password, stored) {
  if (!stored || !stored.startsWith("pbkdf2$")) return false;
  const [, iterations, salt, expected] = stored.split("$");
  const hash = await pbkdf2(password, fromB64(salt), Number(iterations));
  return safeEqual(toB64(hash), expected);
}

// AES-256-GCM with a 32-byte key given as base64 (VAULT_KEY secret).
async function vaultKey(secret) {
  const raw = fromB64(secret);
  if (raw.length !== 32) throw new Error("VAULT_KEY doit être une clé de 32 octets encodée en base64.");
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function encryptSecret(secret, plaintext, aad) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await vaultKey(secret);
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: encoder.encode(aad) }, key, encoder.encode(plaintext));
  return { ciphertext: toB64(data), iv: toB64(iv) };
}

export async function decryptSecret(secret, { ciphertext, iv }, aad) {
  const key = await vaultKey(secret);
  const data = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromB64(iv), additionalData: encoder.encode(aad) },
    key,
    fromB64(ciphertext)
  );
  return new TextDecoder().decode(data);
}
