/**
 * Report and block (App Review 1.2), native port of src/hooks/useModeration.ts
 * (keep in step). One module and one blocked-users store for every screen that
 * shows other people's content (social, watch party, round chat and comments).
 * The functions take the client, so bun tests run them; the hooks load the native
 * client lazily. Nothing here throws.
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { capture } from '@/lib/posthog';
import { logger } from '@/lib/logger';
import type { SupabaseClient } from '@supabase/supabase-js';

export type ReportTargetType = 'profile' | 'watch_party_message' | 'round_message' | 'round_comment' | 'feed_round';
export type ReportReason = 'harassment' | 'hate' | 'sexual' | 'spam' | 'violence' | 'other';

export interface ReportTarget { targetType: ReportTargetType; targetId: string; targetUserId?: string | null }
export interface ReportInput extends ReportTarget { reason: ReportReason; details?: string | null }
export interface ModerationResult { success: boolean; error?: string; alreadyReported?: boolean }

/** Copies of src/lib/moderationText.ts (its type import pulls web hooks into tsc). */
export const REPORT_REASONS: { value: ReportReason; label: string }[] = [
  { value: 'harassment', label: 'Harassment or bullying' },
  { value: 'hate', label: 'Hate speech' },
  { value: 'sexual', label: 'Sexual content' },
  { value: 'spam', label: 'Spam' },
  { value: 'violence', label: 'Violence or threats' },
  { value: 'other', label: 'Something else' },
];
export const REPORT_THANKS = "Thanks. We'll review it within 24 hours.";
export const BLOCK_WARNING =
  "You won't see their messages, comments or rounds, and they can't send you friend requests or notifications.";
export const REPORT_DETAILS_MAX = 500;
export function firstName(name: string | null | undefined): string {
  return (name ?? '').trim().split(/\s+/)[0] || 'this golfer';
}

const UNIQUE_VIOLATION = '23505';
const code = (e: unknown) => (e as { code?: string } | null)?.code;

// Blocked set: one per signed-in user, shared by every screen.
const EMPTY: ReadonlySet<string> = new Set();
let state: { userId: string | null; ids: ReadonlySet<string>; loaded: boolean } = { userId: null, ids: EMPTY, loaded: false };
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();
function set(next: typeof state) { state = next; listeners.forEach((l) => l()); }

export function subscribeBlocked(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }
export function blockedSnapshot() { return state; }
export function blockedIdsFor(userId: string | null | undefined): ReadonlySet<string> {
  return userId && state.userId === userId ? state.ids : EMPTY;
}
export function __resetBlockStore() { state = { userId: null, ids: EMPTY, loaded: false }; pending = null; }

/** Loads the user's blocks once. Concurrent callers wait for the same request; a failure is retried next time. */
export function loadBlockedUsers(client: SupabaseClient, userId: string): Promise<void> {
  if (state.userId === userId && state.loaded) return Promise.resolve();
  if (state.userId === userId && pending) return pending;
  set({ userId, ids: state.userId === userId ? state.ids : EMPTY, loaded: false });
  const run = (async () => {
    try {
      const { data, error } = await client.from('user_blocks').select('blocked_id').eq('blocker_id', userId);
      if (error) throw error;
      if (state.userId !== userId) return; // switched user meanwhile
      const ids = new Set([...state.ids, ...((data ?? []) as { blocked_id: string }[]).map((r) => r.blocked_id)]);
      set({ userId, ids, loaded: true });
    } catch (err) {
      logger.warn('Could not load blocked users', { data: { err: String(err) } });
    }
  })().finally(() => { if (pending === run) pending = null; });
  pending = run;
  return run;
}

export function withoutBlocked<T>(items: T[], blocked: ReadonlySet<string>, authorOf: (item: T) => string | null | undefined): T[] {
  if (blocked.size === 0) return items;
  return items.filter((i) => { const a = authorOf(i); return !a || !blocked.has(a); });
}

export async function reportContent(client: SupabaseClient, userId: string | null, input: ReportInput): Promise<ModerationResult> {
  if (!userId) return { success: false, error: 'Sign in to report.' };
  if (!input.targetId) return { success: false, error: "Couldn't send your report. Try again." };
  try {
    const { error } = await client.from('content_reports').insert({
      reporter_id: userId,
      target_type: input.targetType,
      target_id: input.targetId,
      target_user_id: input.targetUserId ?? null,
      reason: input.reason,
      details: input.details?.trim().slice(0, REPORT_DETAILS_MAX) || null,
    });
    if (error) {
      if (code(error) === UNIQUE_VIOLATION) return { success: true, alreadyReported: true };
      throw error;
    }
    // Never the content or the details: only what kind of thing and why.
    capture('content_reported', { target_type: input.targetType, reason: input.reason });
    return { success: true };
  } catch (err) {
    logger.error('Report failed', err);
    return { success: false, error: "Couldn't send your report. Check your connection and try again." };
  }
}

export async function blockUser(client: SupabaseClient, userId: string | null, blockedId: string): Promise<ModerationResult> {
  if (!userId) return { success: false, error: 'Sign in to block.' };
  if (!blockedId || blockedId === userId) return { success: false, error: "You can't block yourself." };
  try {
    const { error } = await client.from('user_blocks').insert({ blocker_id: userId, blocked_id: blockedId });
    if (error && code(error) !== UNIQUE_VIOLATION) throw error;
  } catch (err) {
    logger.error('Block failed', err);
    return { success: false, error: "Couldn't block. Check your connection and try again." };
  }
  set({ userId, ids: new Set([...blockedIdsFor(userId), blockedId]), loaded: state.userId === userId && state.loaded });
  capture('user_blocked');
  // Blocking ends any friendship or request between the two. The block stands if this fails.
  try {
    const { error } = await client.from('friendships').delete()
      .or(`and(user_id.eq.${userId},friend_id.eq.${blockedId}),and(user_id.eq.${blockedId},friend_id.eq.${userId})`);
    if (error) throw error;
  } catch (err) {
    logger.warn('Could not remove friendship after block', { data: { err: String(err) } });
  }
  return { success: true };
}

export async function unblockUser(client: SupabaseClient, userId: string | null, blockedId: string): Promise<ModerationResult> {
  if (!userId) return { success: false, error: 'Sign in to unblock.' };
  try {
    const { error } = await client.from('user_blocks').delete().eq('blocker_id', userId).eq('blocked_id', blockedId);
    if (error) throw error;
  } catch (err) {
    logger.error('Unblock failed', err);
    return { success: false, error: "Couldn't unblock. Check your connection and try again." };
  }
  if (state.userId === userId) set({ ...state, ids: new Set([...state.ids].filter((i) => i !== blockedId)) });
  capture('user_unblocked');
  return { success: true };
}

// --- hooks ---
// Required lazily so tests never load the native client.
const nativeClient = () => (require('../supabase') as { supabase: SupabaseClient }).supabase;

/** Who the user has blocked; loads once and re-renders on block and unblock. */
export function useBlockedIds(userId: string | null): ReadonlySet<string> {
  useSyncExternalStore(subscribeBlocked, blockedSnapshot, blockedSnapshot);
  useEffect(() => { if (userId) void loadBlockedUsers(nativeClient(), userId); }, [userId]);
  return blockedIdsFor(userId);
}

export function useModeration(userId: string | null) {
  const blockedIds = useBlockedIds(userId);
  const report = useCallback((input: ReportInput) => reportContent(nativeClient(), userId, input), [userId]);
  const block = useCallback((id: string) => blockUser(nativeClient(), userId, id), [userId]);
  return { blockedIds, report, block };
}
