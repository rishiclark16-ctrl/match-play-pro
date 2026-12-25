import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { capture } from '@/lib/posthog';
import { logger } from '@/lib/logger';

/**
 * Report and block (App Review Guideline 1.2).
 *
 * - `report()` files a row in `content_reports`. Reporting the same thing twice is a
 *   success ("already reported"), never an error.
 * - `block()` / `unblock()` write `user_blocks`. Blocking also removes any friendship
 *   or friend request between the two people.
 * - The blocked set is loaded once per signed-in user and kept in a module store, so
 *   every component (chat, comments, feed, profile, friends) agrees on who is blocked
 *   and updates together when someone blocks or unblocks.
 *
 * Nothing here throws: every call returns `{ success, error? }`.
 */

export type ReportTargetType =
  | 'profile'
  | 'watch_party_message'
  | 'round_message'
  | 'round_comment'
  | 'feed_round'
  | 'tournament_post';

export type ReportReason = 'harassment' | 'hate' | 'sexual' | 'spam' | 'violence' | 'other';

export interface ReportInput {
  targetType: ReportTargetType;
  targetId: string;
  /** The author / owner of the content, when known. */
  targetUserId?: string | null;
  reason: ReportReason;
  details?: string | null;
}

export interface ModerationResult {
  success: boolean;
  error?: string;
  /** True when the user had already reported this (the report still stands). */
  alreadyReported?: boolean;
}

export const REPORT_DETAILS_MAX = 500;

const UNIQUE_VIOLATION = '23505';

// The client is read through `db` so tests can hand in a stand-in directly (bun shares
// module mocks of the Supabase client across test files, so spying on it is unreliable).
type Db = Pick<typeof supabase, 'from'>;
let db: Db = supabase;

/** Test seam: use a stand-in client (null restores the real one). */
export function __setModerationClientForTests(client: Db | null) {
  db = client ?? supabase;
}

// ---------------------------------------------------------------------------
// Blocked-users store (shared by every component, loaded once per user)
// ---------------------------------------------------------------------------

type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

interface BlockState {
  userId: string | null;
  ids: ReadonlySet<string>;
  status: LoadStatus;
}

const EMPTY: ReadonlySet<string> = new Set();
let blockState: BlockState = { userId: null, ids: EMPTY, status: 'idle' };
const listeners = new Set<() => void>();

function setBlockState(next: BlockState) {
  blockState = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function getSnapshot() {
  return blockState;
}

/** Loads the signed-in user's blocks once. Safe to call from every mount. */
export async function loadBlockedUsers(userId: string): Promise<void> {
  if (blockState.userId === userId && (blockState.status === 'loading' || blockState.status === 'ready')) return;
  setBlockState({ userId, ids: blockState.userId === userId ? blockState.ids : EMPTY, status: 'loading' });
  try {
    const { data, error } = await db
      .from('user_blocks')
      .select('blocked_id')
      .eq('blocker_id', userId);
    if (blockState.userId !== userId) return; // signed out / switched user meanwhile
    if (error) throw error;
    const rows = Array.isArray(data) ? (data as { blocked_id: string }[]) : [];
    setBlockState({ userId, ids: new Set(rows.map((r) => r.blocked_id)), status: 'ready' });
  } catch (err) {
    if (blockState.userId !== userId) return;
    logger.warn('Could not load blocked users', { data: { err: String(err) } });
    setBlockState({ ...blockState, status: 'error' });
  }
}

function addBlocked(userId: string, blockedId: string) {
  const ids = new Set(blockState.userId === userId ? blockState.ids : EMPTY);
  ids.add(blockedId);
  setBlockState({ userId, ids, status: blockState.userId === userId ? blockState.status : 'idle' });
}

function removeBlocked(userId: string, blockedId: string) {
  if (blockState.userId !== userId) return;
  const ids = new Set(blockState.ids);
  ids.delete(blockedId);
  setBlockState({ ...blockState, ids });
}

/**
 * The blocked set right now, without subscribing to changes. For code that only needs
 * it when it runs (search, list filtering on the next render).
 */
export function blockedIdsFor(userId: string | null | undefined): ReadonlySet<string> {
  return userId && blockState.userId === userId ? blockState.ids : EMPTY;
}

/** Test seam: reset the shared store between tests. */
export function __resetBlockStoreForTests() {
  blockState = { userId: null, ids: EMPTY, status: 'idle' };
}

/** Drops anything authored by a blocked user. */
export function withoutBlocked<T>(items: T[], blocked: ReadonlySet<string>, authorOf: (item: T) => string | null | undefined): T[] {
  if (blocked.size === 0) return items;
  return items.filter((item) => {
    const author = authorOf(item);
    return !author || !blocked.has(author);
  });
}

/**
 * Read-only view of who the signed-in user has blocked. Loads the list the first
 * time any component asks for it.
 */
export function useBlockedUsers() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  useEffect(() => {
    if (userId) void loadBlockedUsers(userId);
  }, [userId]);

  const blockedIds = userId && state.userId === userId ? state.ids : EMPTY;
  const isBlocked = useCallback((id: string | null | undefined) => !!id && blockedIds.has(id), [blockedIds]);

  return { blockedIds, isBlocked };
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

function errorCode(err: unknown): string | undefined {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

export function useModeration() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { blockedIds, isBlocked } = useBlockedUsers();

  const report = useCallback(async (input: ReportInput): Promise<ModerationResult> => {
    if (!userId) return { success: false, error: 'Sign in to report.' };
    if (!input.targetId) return { success: false, error: "Couldn't send your report. Try again." };
    const details = input.details?.trim().slice(0, REPORT_DETAILS_MAX) || null;
    try {
      const { error } = await db.from('content_reports').insert({
        reporter_id: userId,
        target_type: input.targetType,
        target_id: input.targetId,
        target_user_id: input.targetUserId ?? null,
        reason: input.reason,
        details,
      });
      if (error) {
        if (errorCode(error) === UNIQUE_VIOLATION) return { success: true, alreadyReported: true };
        throw error;
      }
      // Never the content or the details: only what kind of thing and why.
      capture('content_reported', { target_type: input.targetType, reason: input.reason });
      return { success: true };
    } catch (err) {
      logger.error('Report failed', err);
      return { success: false, error: "Couldn't send your report. Check your connection and try again." };
    }
  }, [userId]);

  const block = useCallback(async (blockedId: string): Promise<ModerationResult> => {
    if (!userId) return { success: false, error: 'Sign in to block.' };
    if (!blockedId || blockedId === userId) return { success: false, error: "You can't block yourself." };
    try {
      const { error } = await db
        .from('user_blocks')
        .insert({ blocker_id: userId, blocked_id: blockedId });
      if (error && errorCode(error) !== UNIQUE_VIOLATION) throw error;
    } catch (err) {
      logger.error('Block failed', err);
      return { success: false, error: "Couldn't block. Check your connection and try again." };
    }

    addBlocked(userId, blockedId);
    capture('user_blocked');

    // Blocking ends any friendship or friend request between the two. The block
    // already stands if this fails, so it is logged, not returned as an error.
    try {
      const { error } = await db
        .from('friendships')
        .delete()
        .or(`and(user_id.eq.${userId},friend_id.eq.${blockedId}),and(user_id.eq.${blockedId},friend_id.eq.${userId})`);
      if (error) throw error;
    } catch (err) {
      logger.warn('Could not remove friendship after block', { data: { err: String(err) } });
    }
    return { success: true };
  }, [userId]);

  const unblock = useCallback(async (blockedId: string): Promise<ModerationResult> => {
    if (!userId) return { success: false, error: 'Sign in to unblock.' };
    try {
      const { error } = await db
        .from('user_blocks')
        .delete()
        .eq('blocker_id', userId)
        .eq('blocked_id', blockedId);
      if (error) throw error;
    } catch (err) {
      logger.error('Unblock failed', err);
      return { success: false, error: "Couldn't unblock. Check your connection and try again." };
    }
    removeBlocked(userId, blockedId);
    capture('user_unblocked');
    return { success: true };
  }, [userId]);

  return { userId, report, block, unblock, blockedIds, isBlocked };
}
