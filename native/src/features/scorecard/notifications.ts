/**
 * Push payloads after a score and at the end of a round. Pure ports of web
 * `lib/scoreSideEffects.ts` and `lib/roundCompletionNotifier.ts` (keep in step);
 * those modules import Capacitor push code at load, so they can't be reused here.
 */
import { calculateMatchPlay, calculateFourballMatchPlay, fourballOptions, generateMatchPlayHeadline } from '@/lib/games/matchPlay';
import type { GameConfig, HoleInfo, PlayerWithScores, Score } from '@/types/golf';

export interface PushPayload { profileIds: string[]; title: string; body: string; data: Record<string, unknown>; type: string }

export function scorePushes(a: { roundId: string; userId: string; userName?: string | null; players: PlayerWithScores[]; hole: number; par: number; playerId: string; score: number }): PushPayload[] {
  const scored = a.players.find(p => p.id === a.playerId);
  if (!scored) return [];
  const first = (scored.name || 'Player').split(' ')[0];
  const data = { roundId: a.roundId, route: `/round/${a.roundId}` };
  const others = a.players.filter(p => p.id !== a.playerId && p.profileId).map(p => p.profileId as string);
  const out: PushPayload[] = [];
  if (a.par === 3 && a.score === 1 && others.length) {
    out.push({ profileIds: others, title: 'ACE! ⛳', body: `${first} just made a hole-in-one on #${a.hole}. The drinks are on them 🍻`, data, type: 'holeInOne' });
  } else if (a.score === a.par - 2 && others.length) {
    out.push({ profileIds: others, title: 'Eagle spotted ⛳', body: `${first} went -2 on #${a.hole}. Nice grip.`, data, type: 'eagleLogged' });
  }
  if (scored.profileId && scored.profileId !== a.userId) {
    const keeper = a.userName?.split(' ')[0] || 'Someone';
    out.push({ profileIds: [scored.profileId], title: 'Score posted ⛳', body: `${keeper} put you down for a ${a.score} on #${a.hole}`, data, type: 'scoreEnteredForYou' });
  }
  return out;
}

export function pressPush(roundId: string, players: PlayerWithScores[], name: string, stakes: number, startHole: number): PushPayload | null {
  const ids = players.filter(p => p.profileId).map(p => p.profileId as string);
  if (!ids.length) return null;
  return { profileIds: ids, title: 'Auto-press! ⛳', body: `${name} is 2 down and got desperate — $${stakes} press from hole ${startHole}`, data: { roundId, route: `/round/${roundId}` }, type: 'pressTriggered' };
}

/** Match headline + the games with `resultHeadline` set, or null when there's no finished match to report. */
export function matchHeadline(round: { holes: number; holeInfo: HoleInfo[]; games?: GameConfig[] }, players: PlayerWithScores[], scores: Score[]): { headline: string; games: GameConfig[] } | null {
  const g = round.games?.find(x => x.type === 'match');
  if (!g) return null;
  const fourball = g.matchPlayFormat === 'fourball' && g.matchPlayTeams?.length === 2;
  let spm: Map<string, Map<number, number>> | undefined;
  if (g.useNet) {
    spm = new Map();
    for (const p of players) if (p.strokesPerHole) spm.set(p.id, p.strokesPerHole);
    if (!spm.size) spm = undefined;
  }
  const r = fourball
    ? calculateFourballMatchPlay(scores, players, round.holeInfo, spm, round.holes as 9 | 18, g.matchPlayTeams!, fourballOptions(g))
    : players.length === 2 ? calculateMatchPlay(scores, players, round.holeInfo, spm, round.holes as 9 | 18) : null;
  if (!r) return null;
  const headline = generateMatchPlayHeadline(r, players);
  if (!headline) return null;
  return { headline, games: (round.games || []).map(x => x.type === 'match' ? { ...x, resultHeadline: headline } : x) };
}

/** Friends of the user who aren't in the round. */
export function friendsToNotify(userId: string, friendships: { user_id: string; friend_id: string }[], players: PlayerWithScores[]): string[] {
  const inRound = new Set(players.map(p => p.profileId).filter(Boolean) as string[]);
  return friendships.map(f => f.user_id === userId ? f.friend_id : f.user_id).filter(id => !inRound.has(id));
}
