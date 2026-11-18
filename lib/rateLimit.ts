/**
 * Small sliding-window rate limiter. It lives in this server process's memory, which is right for one server;
 * with several servers each keeps its own count, so the effective limit is looser (see README, "Deploying").
 */
export interface Limit { limit: number; windowMs: number }
export interface LimitResult { ok: boolean; retryAfterSec: number }

const store = ((globalThis as unknown as { __rl?: Map<string, number[]> }).__rl ??= new Map<string, number[]>());

export function rateLimit(key: string, { limit, windowMs }: Limit, now = Date.now()): LimitResult {
  const hits = (store.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    store.set(key, hits);
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((hits[0] + windowMs - now) / 1000)) };
  }
  hits.push(now);
  store.set(key, hits);
  if (store.size > 10_000) for (const [k, v] of store) if (!v.some((t) => now - t < windowMs)) store.delete(k); // bound memory
  return { ok: true, retryAfterSec: 0 };
}

export const resetRateLimits = () => store.clear();

/** The limits used across the app, in one place. */
export const LIMITS = {
  login: { limit: 8, windowMs: 10 * 60_000 },
  register: { limit: 10, windowMs: 60 * 60_000 },
  forgot: { limit: 4, windowMs: 60 * 60_000 },
  resend: { limit: 4, windowMs: 60 * 60_000 },
  emailTranscript: { limit: 5, windowMs: 60 * 60_000 },
  translate: { limit: 60, windowMs: 60_000 },
} satisfies Record<string, Limit>;

export const waitMessage = (r: LimitResult) => `Too many attempts. Please wait ${r.retryAfterSec >= 90 ? `${Math.ceil(r.retryAfterSec / 60)} minutes` : `${r.retryAfterSec} seconds`} and try again.`;
