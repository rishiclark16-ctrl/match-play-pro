/**
 * Client-side sign-in limit, sliding window, per phone: 10 attempts in 15 minutes.
 * Same idea as src/lib/rateLimiter.ts, with AsyncStorage (injected) instead of
 * localStorage so it survives a restart. A courtesy brake only: the server has its own.
 */
import { formatResetTime } from '@/lib/rateLimiter';

export const AUTH_LIMIT = { max: 10, windowMs: 15 * 60 * 1000 };
export const AUTH_LIMIT_KEY = 'match-auth-attempts';

export interface LimitStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<unknown>;
}

export function createAuthLimiter(storage: LimitStorage, now: () => number = Date.now) {
  // The copy in memory keeps counting if storage can't be read or written.
  let memory: number[] = [];
  let chain: Promise<unknown> = Promise.resolve();

  const stored = async (): Promise<number[]> => {
    try {
      const parsed: unknown = JSON.parse((await storage.getItem(AUTH_LIMIT_KEY)) ?? '[]');
      return Array.isArray(parsed) ? parsed.filter((t): t is number => typeof t === 'number') : [];
    } catch { return []; }
  };

  const attempt = async (): Promise<{ allowed: boolean; resetInMs: number }> => {
    const at = now();
    const saved = await stored();
    const recent = [...new Set([...saved, ...memory])].filter(t => t > at - AUTH_LIMIT.windowMs && t <= at).sort((a, b) => a - b);
    if (recent.length >= AUTH_LIMIT.max) {
      memory = recent;
      return { allowed: false, resetInMs: recent[0] + AUTH_LIMIT.windowMs - at };
    }
    // Two attempts in the same millisecond must both count.
    let t = at;
    while (recent.includes(t)) t -= 1;
    memory = [...recent, t];
    try { await storage.setItem(AUTH_LIMIT_KEY, JSON.stringify(memory)); } catch { /* memory still counts */ }
    return { allowed: true, resetInMs: 0 };
  };

  return {
    /** Records the attempt; returns what to tell them when there have been too many. */
    check(kind: 'sign in' | 'sign up'): Promise<string | null> {
      const next = chain.then(attempt);
      chain = next.catch(() => {});
      return next.then(r => (r.allowed ? null : `Too many ${kind} attempts. Please try again in ${formatResetTime(r.resetInMs)}.`));
    },
  };
}
