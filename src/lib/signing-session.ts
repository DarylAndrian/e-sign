import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { getSigningSession } from "@/lib/db";

export const SIGNING_SESSION_COOKIE = "esign_sign_session";
export const SIGNING_SESSION_SECONDS = 2 * 60 * 60;

export function hashSigningToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

/** True when the request carries a valid password-verified session for this link. */
export async function hasSigningSession(request: NextRequest, linkId: string) {
  const token = request.cookies.get(SIGNING_SESSION_COOKIE)?.value;
  if (!token) return false;
  return Boolean(await getSigningSession(linkId, hashSigningToken(token)));
}
