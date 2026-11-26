import { NextRequest, NextResponse } from "next/server";
import { adminCookieOptions, createAdminSessionToken, verifyAdminCredentials } from "@/lib/auth";
import { clientIp, createFailureLimiter } from "@/lib/rate-limit";

const limiter = createFailureLimiter({ maxFailures: 10, windowMs: 15 * 60 * 1000 });

export async function POST(request: NextRequest) {
  const key = clientIp(request);
  if (limiter.isBlocked(key)) {
    return NextResponse.json({ error: "Too many attempts. Try again in a few minutes." }, { status: 429 });
  }

  const body = await request.json().catch(() => null) as { username?: unknown; password?: unknown } | null;
  const username = typeof body?.username === "string" ? body.username.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!username || !password) {
    return NextResponse.json({ error: "Enter your username and password." }, { status: 400 });
  }

  if (!(await verifyAdminCredentials(username, password))) {
    limiter.recordFailure(key);
    return NextResponse.json({ error: "The username or password is incorrect." }, { status: 401 });
  }

  limiter.reset(key);
  const response = NextResponse.json({ success: true });
  response.cookies.set({ ...adminCookieOptions(), value: await createAdminSessionToken() });
  return response;
}
