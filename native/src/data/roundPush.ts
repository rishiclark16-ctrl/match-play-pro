/**
 * The round pushes the web app sends besides the invite, through send-push.
 * Ports of useCreateSupabaseRound ("is on the course") and
 * src/lib/watchPartyNotification.ts ("Friends teed off"): keep in step.
 * Never critical: nothing here throws, failures go to the logger.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { logger } from '@/lib/logger';

const BATCH = 200; // send-push's recipient limit

async function send(client: SupabaseClient, profileIds: string[], title: string, body: string, data: Record<string, unknown>, type: string) {
  const { error } = await client.functions.invoke('send-push', { body: { profileIds: profileIds.slice(0, BATCH), title, body, data, type } });
  if (error) throw error;
}

/** After a round is created: friends who aren't in it can watch live. */
export async function notifyFriendsRoundStarted(client: SupabaseClient, input: {
  userId: string; roundId: string; courseName: string; creatorName?: string; playerProfileIds: string[];
}): Promise<void> {
  const { userId, roundId, courseName } = input;
  try {
    const { data, error } = await client.from('friendships').select('user_id, friend_id')
      .eq('status', 'accepted').or(`user_id.eq.${userId},friend_id.eq.${userId}`);
    if (error) throw error;
    const inRound = new Set([userId, ...input.playerProfileIds]);
    const friendIds = ((data ?? []) as { user_id: string; friend_id: string }[])
      .map(f => (f.user_id === userId ? f.friend_id : f.user_id))
      .filter(id => !inRound.has(id));
    if (!friendIds.length) return;
    await send(client, friendIds, `${input.creatorName || 'A friend'} is on the course ⛳`, `Live at ${courseName} — tap to spectate`,
      { roundId, route: `/round/${roundId}?spectator=true` }, 'friendStartedRound');
  } catch (err) {
    logger.error('Friends-on-the-course push failed', err);
  }
}

export function teedOffNames(names: string[]): string {
  if (names.length === 0) return 'Your friends';
  if (names.length === 1) return names[0];
  if (names.length <= 4) return `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
  return `${names[0]}, ${names[1]} & ${names.length - 2} others`;
}

/** On a round's first score: friends of everyone playing, once per round. */
export async function broadcastWatchParty(client: SupabaseClient, roundId: string, courseName: string, playerNames: string[]): Promise<void> {
  try {
    const { data: existing } = await client.from('watch_party_notifications').select('round_id').eq('round_id', roundId).maybeSingle();
    if (existing) return;
    const { data, error } = await client.rpc('get_watch_party_recipients', { p_round_id: roundId });
    if (error) throw error;
    const profileIds = ((data ?? []) as { profile_id: string }[]).map(r => r.profile_id);
    if (!profileIds.length) return;
    await send(client, profileIds, 'Friends teed off ⛳', `${teedOffNames(playerNames)} just started at ${courseName} — join the peanut gallery`,
      { roundId, route: `/watch/${roundId}`, type: 'watch_party' }, 'watch_party');
    await client.from('watch_party_notifications').insert({ round_id: roundId, recipient_count: profileIds.length });
  } catch (err) {
    logger.error('Watch party push failed', err);
  }
}
