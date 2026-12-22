/**
 * Creates a round on Supabase. Native port of useCreateSupabaseRound (keep in step).
 * Delete-on-failure: if players (or ghost scores) fail, the round row is removed.
 */
import * as Crypto from 'expo-crypto';
import { supabase } from '../supabase';
import { notifyFriendsRoundStarted } from './roundPush';
import { buildRoundRows, isAuthErrorLike, makeJoinCode, type CreateRoundInput, type CreateRoundResult } from './createRoundRows';

type Client = typeof supabase;

export async function createRound(input: CreateRoundInput, client: Client = supabase, uuid: () => string = Crypto.randomUUID): Promise<CreateRoundResult> {
  const { data: { session } } = await client.auth.getSession();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: 'Session expired. Please sign in again.', isAuthError: true };
  const roundId = uuid();
  const joinCode = makeJoinCode();
  const rows = buildRoundRows(input, { userId, roundId, joinCode, playerIds: input.players.map(() => uuid()) });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error: roundError } = await client.from('rounds').insert(rows.round as any);
  if (roundError) {
    const auth = isAuthErrorLike(roundError);
    return { ok: false, error: auth ? 'Session expired. Please sign in again.' : `Couldn't create the round: ${roundError.message}`, isAuthError: auth };
  }
  try {
    const { error: pErr } = await client.from('players').insert(rows.players);
    if (pErr) throw pErr;
    if (rows.ghostScores.length) {
      const { error: gErr } = await client.from('scores').insert(rows.ghostScores);
      if (gErr) throw gErr;
    }
  } catch (err) {
    await client.from('rounds').delete().eq('id', roundId).then(() => undefined, () => undefined);
    const auth = isAuthErrorLike(err);
    return { ok: false, error: auth ? 'Session expired. Please sign in again.' : (err as { message?: string })?.message ?? "Couldn't create the round.", isAuthError: auth };
  }
  if (rows.inviteeProfileIds.length) {
    client.functions.invoke('send-push', {
      body: { profileIds: rows.inviteeProfileIds, title: "You're teeing off ⛳", body: `Added to a round at ${input.courseName}`, data: { roundId, route: `/round/${roundId}` }, type: 'roundInvites' },
    }).catch(() => undefined);
  }
  // Not awaited: the golfer goes straight to the scorecard.
  void notifyFriendsRoundStarted(client, {
    userId, roundId, courseName: input.courseName, creatorName: input.players[0]?.name,
    playerProfileIds: input.players.flatMap(p => (p.profileId ? [p.profileId] : [])),
  });
  return { ok: true, roundId, joinCode };
}
