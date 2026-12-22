/**
 * Scorecard writes outside the UseRound contract: side bets, presses, pushes,
 * scorekeepers, round-end notifications. Never throw; demo rounds write nothing.
 */
import { supabase } from '../../supabase';
import type { Press } from '@/types/golf';
import { propBetRow, type PropBet } from './sideBets';
import { pressRow } from './presses';
import type { PushPayload } from './notifications';

export type Result = { ok: true } | { ok: false; message: string };
const isDemo = (roundId: string) => roundId.startsWith('demo');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
const msg = (e: unknown) => (e as { message?: string })?.message || "Couldn't save. Try again.";

export async function insertPropBet(b: PropBet): Promise<Result> {
  if (isDemo(b.roundId)) return { ok: true };
  try {
    const { error } = await db.from('prop_bets').insert(propBetRow(b));
    return error ? { ok: false, message: msg(error) } : { ok: true };
  } catch (e) { return { ok: false, message: msg(e) }; }
}

export async function setPropBetWinner(b: PropBet): Promise<Result> {
  if (isDemo(b.roundId)) return { ok: true };
  try {
    const { error } = await db.from('prop_bets')
      .update({ winner_id: b.winnerId || null, description: b.description || null, stakes: b.stakes }).eq('id', b.id);
    return error ? { ok: false, message: msg(error) } : { ok: true };
  } catch (e) { return { ok: false, message: msg(e) }; }
}

/** 23505 (another phone already added it) counts as done, like web. */
export async function insertPress(roundId: string, p: Press): Promise<Result> {
  if (isDemo(roundId)) return { ok: true };
  try {
    const { error } = await db.from('presses').insert(pressRow(roundId, p));
    if (error && error.code === '23505') return { ok: true };
    return error ? { ok: false, message: msg(error) } : { ok: true };
  } catch (e) { return { ok: false, message: msg(e) }; }
}

/** send-push edge function (filters recipients server-side). Non-critical. */
export function sendPush(p: PushPayload, roundId: string): void {
  if (isDemo(roundId) || p.profileIds.length === 0) return;
  Promise.resolve(db.functions.invoke('send-push', { body: p })).catch(() => {});
}

export async function loadScorekeepers(roundId: string): Promise<string[]> {
  if (isDemo(roundId)) return [];
  try {
    const { data } = await db.from('rounds').select('scorekeeper_ids').eq('id', roundId).maybeSingle();
    return (data?.scorekeeper_ids as string[]) ?? [];
  } catch { return []; }
}

/** Creator only (rounds UPDATE policy). 0 rows back means not allowed. */
export async function saveScorekeepers(roundId: string, ids: string[]): Promise<Result> {
  if (isDemo(roundId)) return { ok: true };
  try {
    const { data, error } = await db.from('rounds').update({ scorekeeper_ids: ids }).eq('id', roundId).select('id');
    if (error) return { ok: false, message: msg(error) };
    return data?.length ? { ok: true } : { ok: false, message: 'Only the round creator can change scorekeepers' };
  } catch (e) { return { ok: false, message: msg(e) }; }
}

export async function acceptedFriendships(userId: string): Promise<{ user_id: string; friend_id: string }[]> {
  try {
    const { data } = await db.from('friendships').select('user_id, friend_id')
      .or(`user_id.eq.${userId},friend_id.eq.${userId}`).eq('status', 'accepted');
    return data ?? [];
  } catch { return []; }
}

export async function profileName(userId: string): Promise<string | null> {
  try {
    const { data } = await db.from('profiles').select('full_name').eq('id', userId).maybeSingle();
    return data?.full_name ?? null;
  } catch { return null; }
}
