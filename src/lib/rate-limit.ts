import type { NextRequest } from "next/server";

/**
 * Best-effort, in-memory failure throttle. Per server instance only, so it
 * slows down guessing rather than guaranteeing a hard limit.
 */
export function createFailureLimiter({ maxFailures, windowMs }: { maxFailures: number; windowMs: number }) {
  const failures = new Map<string, { count: number; resetAt: number }>();

  return {
    isBlocked(key: string, now = Date.now()) {
      const entry = failures.get(key);
      return Boolean(entry && entry.resetAt > now && entry.count >= maxFailures);
    },
    recordFailure(key: string, now = Date.now()) {
      const entry = failures.get(key);
      const current = entry && entry.resetAt > now ? entry : { count: 0, resetAt: now + windowMs };
      current.count += 1;
      failures.set(key, current);
      if (failures.size > 10_000) {
        for (const [k, v] of failures) if (v.resetAt <= now) failures.delete(k);
      }
    },
    reset(key: string) {
      failures.delete(key);
    },
  };
}

export function clientIp(request: NextRequest) {
  return request.headers.get("x-nf-client-connection-ip")
    || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || "unknown";
}
