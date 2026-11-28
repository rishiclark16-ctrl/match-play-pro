/**
 * Sign-in error text a golfer can act on.
 *
 * When the server can't be reached (no signal, or the backend is paused or down),
 * supabase-js reports things like "Failed to fetch", "Load failed" (Safari/iOS) or a
 * 5xx status. Those used to reach a toast that wasn't mounted, so the login screen
 * just sat there (App Store review: "Can't get past the login splash screen").
 */
export const CANT_REACH = "Can't reach MATCH right now. Check your signal and try again.";

export function isNetworkAuthError(error: unknown): boolean {
  if (!error) return false;
  const e = error as { message?: string; status?: number; name?: string };
  if (typeof e.status === 'number' && (e.status >= 500 || e.status === 0)) return true;
  const msg = `${e.name ?? ''} ${e.message ?? ''}`;
  return /failed to fetch|load failed|network|timed? ?out|timeout|abort|fetch failed|ECONN|offline|AuthRetryableFetchError/i.test(msg);
}

export function friendlyAuthError(error: unknown): string {
  if (isNetworkAuthError(error)) return CANT_REACH;
  const msg = (error as { message?: string } | null)?.message ?? '';
  if (/invalid login/i.test(msg)) return 'Invalid email or password';
  if (/already registered/i.test(msg)) return 'Email already registered. Try signing in.';
  if (/email not confirmed/i.test(msg)) return 'Confirm your email first: check your inbox for the link.';
  return msg || 'Something went wrong. Try again.';
}

/**
 * The user from the session saved on this phone, without asking the server. Used when
 * the server can't be reached at launch so a signed-in golfer still gets into the app
 * (scores are kept on the phone and synced later).
 */
export function storedSessionUser<T = unknown>(storage: Pick<Storage, 'length' | 'key' | 'getItem'> = localStorage): T | null {
  try {
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (!k || !/^sb-.*-auth-token$/.test(k)) continue;
      const raw = storage.getItem(k);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as { user?: T; currentSession?: { user?: T } };
      const user = parsed.user ?? parsed.currentSession?.user;
      if (user) return user;
    }
  } catch { /* unreadable storage: treat as signed out */ }
  return null;
}
