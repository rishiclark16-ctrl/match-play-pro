/**
 * Report and block (App Review 1.2). Same behaviour as src/hooks/useModeration.ts
 * (keep in step): reports go to content_reports (a repeat is a success), blocking
 * writes user_blocks and removes any friendship, and the blocked list is shared by
 * every screen. Nothing throws.
 * Small on purpose: the social screens may want the same module.
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { track } from '../services/analytics';

// Copied, not imported: the web hook and moderationText pull in web-only modules.
export type ReportTargetType = 'profile' | 'watch_party_message' | 'round_message' | 'round_comment' | 'feed_round';
export type ReportReason = 'harassment' | 'hate' | 'sexual' | 'spam' | 'violence' | 'other';
export const REPORT_DETAILS_MAX = 500;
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

/** The slice of the Supabase client used here (a stand-in in tests). */
export interface ModerationDb { from: (table: string) => any }

export interface ReportInput {
  targetType: ReportTargetType; targetId: string; targetUserId?: string | null;
  reason: ReportReason; details?: string | null;
}
export type ModerationResult = { success: true; alreadyReported?: boolean } | { success: false; error: string };

const UNIQUE = '23505';
const codeOf = (e: unknown) => (e as { code?: string } | null)?.code;

export async function fileReport(db: ModerationDb, userId: string, input: ReportInput): Promise<ModerationResult> {
  const details = input.details?.trim().slice(0, REPORT_DETAILS_MAX) || null;
  try {
    const { error } = await db.from('content_reports').insert({
      reporter_id: userId, target_type: input.targetType, target_id: input.targetId,
      target_user_id: input.targetUserId ?? null, reason: input.reason, details,
    });
    if (error) {
      if (codeOf(error) === UNIQUE) return { success: true, alreadyReported: true };
      throw error;
    }
    track('content_reported', { target_type: input.targetType, reason: input.reason }); // never the content
    return { success: true };
  } catch {
    return { success: false, error: "Couldn't send your report. Check your connection and try again." };
  }
}

export async function blockUser(db: ModerationDb, userId: string, blockedId: string): Promise<ModerationResult> {
  if (!blockedId || blockedId === userId) return { success: false, error: "You can't block yourself." };
  try {
    const { error } = await db.from('user_blocks').insert({ blocker_id: userId, blocked_id: blockedId });
    if (error && codeOf(error) !== UNIQUE) throw error;
  } catch {
    return { success: false, error: "Couldn't block. Check your connection and try again." };
  }
  track('user_blocked');
  try { // the block already stands if this fails
    await db.from('friendships').delete()
      .or(`and(user_id.eq.${userId},friend_id.eq.${blockedId}),and(user_id.eq.${blockedId},friend_id.eq.${userId})`);
  } catch { /* ignore */ }
  return { success: true };
}

/** Drops anything authored by a blocked user. */
export function withoutBlocked<T>(items: T[], blocked: ReadonlySet<string>, authorOf: (i: T) => string | null | undefined): T[] {
  if (!blocked.size) return items;
  return items.filter(i => { const a = authorOf(i); return !a || !blocked.has(a); });
}

// --- shared blocked store ---
let owner: string | null = null;
let blocked: ReadonlySet<string> = new Set();
const EMPTY: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
// Required lazily so tests never load the native client.
const client = () => (require('../supabase') as { supabase: ModerationDb }).supabase;

async function load(userId: string) {
  if (owner === userId) return;
  owner = userId; blocked = new Set(); emit();
  try {
    const { data, error } = await client().from('user_blocks').select('blocked_id').eq('blocker_id', userId);
    if (error) throw error;
    if (owner !== userId) return;
    blocked = new Set([...blocked, ...((data ?? []) as { blocked_id: string }[]).map(r => r.blocked_id)]);
    emit();
  } catch {
    if (owner === userId) owner = null; // try again next time
  }
}

export function useModeration(userId: string | null) {
  const snapshot = useSyncExternalStore(subscribe, () => blocked, () => blocked);
  useEffect(() => { if (userId) void load(userId); }, [userId]);
  const report = useCallback((input: ReportInput): Promise<ModerationResult> =>
    userId ? fileReport(client(), userId, input) : Promise.resolve({ success: false, error: 'Sign in to report.' }), [userId]);
  const block = useCallback(async (id: string): Promise<ModerationResult> => {
    if (!userId) return { success: false, error: 'Sign in to block.' };
    const res = await blockUser(client(), userId, id);
    if (res.success) { blocked = new Set([...blocked, id]); emit(); }
    return res;
  }, [userId]);
  return { blockedIds: userId && owner === userId ? snapshot : EMPTY, report, block };
}
