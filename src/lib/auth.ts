/**
 * Admin authentication.
 *
 * A single admin account is configured through environment variables
 * (ADMIN_USERNAME / ADMIN_PASSWORD, defaulting to admin / admin123 for now).
 * After login the browser receives an HMAC-signed, httpOnly session cookie.
 *
 * Only Web Crypto APIs are used so this module works in both middleware and
 * route handlers.
 */

export const ADMIN_SESSION_COOKIE = "esign_admin_session";
export const ADMIN_SESSION_SECONDS = 12 * 60 * 60;

const DEFAULT_USERNAME = "admin";
const DEFAULT_PASSWORD = "admin123";
// Development fallback only. Set AUTH_SECRET in every deployed environment so
// session cookies cannot be forged by someone who has read this source file.
const DEV_SECRET = "e-sign-dev-secret-change-me";

const encoder = new TextEncoder();

function adminUsername() {
  return process.env.ADMIN_USERNAME || DEFAULT_USERNAME;
}

function adminPassword() {
  return process.env.ADMIN_PASSWORD || DEFAULT_PASSWORD;
}

function authSecret() {
  return process.env.AUTH_SECRET || DEV_SECRET;
}

function toBase64Url(bytes: ArrayBuffer) {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function hmac(value: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(authSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return toBase64Url(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));
}

/** Constant-time string comparison (compares SHA-256 digests of both inputs). */
async function safeEqual(a: string, b: string) {
  const [da, db] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b)),
  ]);
  const va = new Uint8Array(da);
  const vb = new Uint8Array(db);
  let diff = 0;
  for (let i = 0; i < va.length; i += 1) diff |= va[i] ^ vb[i];
  return diff === 0;
}

export async function verifyAdminCredentials(username: string, password: string) {
  const [userOk, passOk] = await Promise.all([
    safeEqual(username, adminUsername()),
    safeEqual(password, adminPassword()),
  ]);
  return userOk && passOk;
}

/** Token format: `<username>.<expiresAtMs>.<hmac>` */
export async function createAdminSessionToken(now = Date.now()) {
  const payload = `${adminUsername()}.${now + ADMIN_SESSION_SECONDS * 1000}`;
  return `${payload}.${await hmac(payload)}`;
}

export async function verifyAdminSessionToken(token: string | undefined, now = Date.now()) {
  if (!token) return false;
  const lastDot = token.lastIndexOf(".");
  if (lastDot <= 0) return false;
  const payload = token.slice(0, lastDot);
  const signature = token.slice(lastDot + 1);
  if (!(await safeEqual(signature, await hmac(payload)))) return false;
  const [username, expiresAt] = [payload.slice(0, payload.lastIndexOf(".")), Number(payload.slice(payload.lastIndexOf(".") + 1))];
  return username === adminUsername() && Number.isFinite(expiresAt) && expiresAt > now;
}

export function adminCookieOptions(maxAge = ADMIN_SESSION_SECONDS) {
  return {
    name: ADMIN_SESSION_COOKIE,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    maxAge,
    path: "/",
  };
}
