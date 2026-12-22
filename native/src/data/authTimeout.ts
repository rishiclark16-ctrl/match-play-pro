/**
 * Auth requests (/auth/v1/) give up after 15 s, like the web client, so a paused
 * or unreachable backend shows an error instead of spinning forever.
 * Pass as `global.fetch` when creating the Supabase client.
 */
export const AUTH_TIMEOUT_MS = 15_000;
/** Launch carries on with the saved session after this long. */
export const LAUNCH_GRACE_MS = 6_000;

export function makeAuthTimeoutFetch(base: typeof fetch = fetch, ms = AUTH_TIMEOUT_MS): typeof fetch {
  return (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url;
    if (!url.includes('/auth/v1/') || init?.signal || typeof AbortController === 'undefined') return base(input, init);
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    return base(input, { ...init, signal: ctrl.signal }).finally(() => clearTimeout(t));
  };
}

/** Turns a sign-in failure into words a golfer can act on. */
export function authErrorMessage(err: unknown): string {
  const m = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (/abort|network|fetch|timed? ?out/i.test(m)) return "Can't reach MATCH right now. Check your signal and try again.";
  if (/invalid login/i.test(m)) return 'That email and password don’t match.';
  return m || 'Sign in failed. Try again.';
}
