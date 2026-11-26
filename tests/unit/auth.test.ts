// @vitest-environment node

import { describe, expect, it } from "vitest";
import { createAdminSessionToken, verifyAdminCredentials, verifyAdminSessionToken } from "@/lib/auth";

describe("admin auth", () => {
  it("accepts the default admin credentials and rejects others", async () => {
    expect(await verifyAdminCredentials("admin", "admin123")).toBe(true);
    expect(await verifyAdminCredentials("admin", "wrong")).toBe(false);
    expect(await verifyAdminCredentials("someone", "admin123")).toBe(false);
  });

  it("issues session tokens that verify until they expire", async () => {
    const now = Date.now();
    const token = await createAdminSessionToken(now);
    expect(await verifyAdminSessionToken(token, now)).toBe(true);
    expect(await verifyAdminSessionToken(token, now + 13 * 60 * 60 * 1000)).toBe(false);
  });

  it("rejects missing and tampered tokens", async () => {
    const token = await createAdminSessionToken();
    const [user, expires, signature] = token.split(".");
    expect(await verifyAdminSessionToken(undefined)).toBe(false);
    expect(await verifyAdminSessionToken(`${user}.${Number(expires) + 1_000_000}.${signature}`)).toBe(false);
    expect(await verifyAdminSessionToken(`${user}.${expires}.${signature.slice(0, -2)}xx`)).toBe(false);
  });
});
