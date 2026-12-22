/**
 * One-time import of what the Capacitor app left in its web view (pure parts only).
 * See docs/native-migration.md "Existing users after the switch".
 *
 * The Capacitor app (origin capacitor://localhost) kept:
 *   - the Supabase session in localStorage under `sb-<project ref>-auth-token`;
 *   - unsynced scores in IndexedDB `match-golf-offline`, store `pendingScores`.
 * Reading them needs a native module (a hidden WKWebView on the default data store
 * serving capacitor://localhost, then JS reads localStorage/IndexedDB). That module
 * does not exist yet, so the import is off: these helpers turn what it would return
 * into the native app's shapes.
 */
import { enqueue, type QueuedScore } from './scoreQueue';

/** Off until the native reader exists and has been tried on a phone over a Capacitor install. */
export const LEGACY_IMPORT_ENABLED = false;

export const LEGACY_PROJECT_REF = 'puqgbsxabcyxrbwwoznn';
export const legacySessionKey = (ref = LEGACY_PROJECT_REF) => `sb-${ref}-auth-token`;

export interface LegacySession {
  refreshToken: string;
  userId: string | null;
}

/** The stored supabase-js session -> refresh token (for `auth.refreshSession`), or null. */
export function parseLegacySession(raw: string | null | undefined): LegacySession | null {
  if (!raw) return null;
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return null; }
  // supabase-js v2 stores the session object; very old builds wrapped it in currentSession.
  const s = (v && typeof v === 'object' && 'currentSession' in v ? (v as { currentSession: unknown }).currentSession : v) as
    { refresh_token?: unknown; user?: { id?: unknown } } | null;
  if (!s || typeof s.refresh_token !== 'string' || s.refresh_token.length < 8) return null;
  return { refreshToken: s.refresh_token, userId: typeof s.user?.id === 'string' ? s.user.id : null };
}

/** A row of the Capacitor app's IndexedDB `pendingScores` store. */
export interface LegacyPendingScore {
  roundId?: unknown;
  playerId?: unknown;
  holeNumber?: unknown;
  strokes?: unknown;
  timestamp?: unknown;
  synced?: unknown;
}

/** Unsynced legacy scores -> native queues per round (latest per player+hole). */
export function legacyScoresToQueues(rows: LegacyPendingScore[]): Record<string, QueuedScore[]> {
  const out: Record<string, QueuedScore[]> = {};
  for (const r of rows) {
    if (r.synced === 1) continue;
    if (typeof r.roundId !== 'string' || typeof r.playerId !== 'string') continue;
    if (typeof r.holeNumber !== 'number' || !Number.isInteger(r.holeNumber) || r.holeNumber < 1 || r.holeNumber > 18) continue;
    if (typeof r.strokes !== 'number' || !Number.isInteger(r.strokes) || r.strokes < 1 || r.strokes > 20) continue;
    const at = typeof r.timestamp === 'number' ? r.timestamp : 0;
    out[r.roundId] = enqueue(out[r.roundId] ?? [], {
      roundId: r.roundId, playerId: r.playerId, holeNumber: r.holeNumber, strokes: r.strokes, at,
    });
  }
  return out;
}

/** Legacy entries win only over older native entries (merge into an existing queue). */
export function mergeQueues(existing: QueuedScore[], legacy: QueuedScore[]): QueuedScore[] {
  return legacy.reduce((q, e) => enqueue(q, e), existing);
}
