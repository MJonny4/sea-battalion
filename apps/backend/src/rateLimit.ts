import type { RequestHandler } from "express";

export interface RateLimiterOptions {
  windowMs: number;
  max: number;
  keyPrefix?: string;
}

export function createRateLimiter(options: RateLimiterOptions): RequestHandler {
  const windowMs = Math.max(100, options.windowMs);
  const max = Math.max(1, options.max);
  const prefix = options.keyPrefix ?? "rl";
  const buckets = new Map<string, number[]>();
  let calls = 0;

  return (request, response, next) => {
    const now = Date.now();
    const cutoff = now - windowMs;

    // Lazily prune expired buckets without timers so tests exit cleanly.
    if (++calls % 100 === 0 || buckets.size > 500) {
      for (const [k, stamps] of buckets) {
        const fresh = stamps.filter(t => t > cutoff);
        if (fresh.length === 0) buckets.delete(k);
        else buckets.set(k, fresh);
      }
    }

    const ip = request.ip || request.socket.remoteAddress || "local";
    const key = `${prefix}:${ip}`;
    const existing = buckets.get(key) ?? [];
    const active = existing.filter(t => t > cutoff);

    if (active.length >= max) {
      const oldest = active[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      response.setHeader("Retry-After", String(retryAfterSec));
      response.status(429).json({
        code: "RATE_LIMITED",
        error: "Too many requests. Please slow down and try again.",
      });
      return;
    }

    active.push(now);
    buckets.set(key, active);
    next();
  };
}
