/** What the offline banner says (web OfflineBanner wording, keep in step). Pure. */
export type BannerState =
  | { kind: 'hidden' }
  | { kind: 'offline'; text: string }
  | { kind: 'syncing'; text: string };

export function bannerState(online: boolean, recentlyOffline: boolean, queued: number): BannerState {
  if (!online) {
    return { kind: 'offline', text: queued > 0 ? `No connection · ${queued} score${queued === 1 ? '' : 's'} queued` : 'No connection' };
  }
  if (recentlyOffline || queued > 0) return { kind: 'syncing', text: queued > 0 ? 'Back online · Syncing…' : 'Back online' };
  return { kind: 'hidden' };
}

/** Total queued scores across rounds, from AsyncStorage entries. */
export const QUEUE_PREFIX = 'match:score-queue:';
export function countQueued(entries: readonly (readonly [string, string | null])[]): number {
  let n = 0;
  for (const [k, v] of entries) {
    if (!k.startsWith(QUEUE_PREFIX) || !v) continue;
    try { const a = JSON.parse(v); if (Array.isArray(a)) n += a.length; } catch { /* ignore */ }
  }
  return n;
}
