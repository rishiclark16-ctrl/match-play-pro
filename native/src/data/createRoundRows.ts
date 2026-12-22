/**
 * Pure part of round creation. Ported from src/hooks/useCreateSupabaseRound.ts
 * (keep in step): client-generated round + player ids, team ids remapped,
 * seat 0 is the creator, ghost players get net-par scores.
 */
import type { GameConfig, HoleInfo, TeeSet } from '@/types/golf';
import { remapTeamPlayerIds } from '@/lib/remapTeamIds';
import { calculatePlayingHandicap, getStrokesPerHole } from '@/lib/handicapUtils';

export interface CreateRoundPlayer {
  /** Id the setup/review screen used; teams in `games` reference it. */
  localId?: string;
  name: string;
  handicap?: number;
  manualStrokes?: number;
  teamId?: string;
  profileId?: string;
  isGhost?: boolean;
  teeSetId?: string;
}

export interface CreateRoundInput {
  courseId: string;
  courseName: string;
  holes: 9 | 18;
  holeInfo: HoleInfo[];
  strokePlay: boolean;
  matchPlay: boolean;
  stakes?: number;
  slope?: number;
  rating?: number;
  handicapMode?: 'auto' | 'manual';
  games: GameConfig[];
  teeSets?: TeeSet[];
  mixedTees?: boolean;
  players: CreateRoundPlayer[];
}

export type CreateRoundResult = { ok: true; roundId: string; joinCode: string } | { ok: false; error: string; isAuthError?: boolean };

const JOIN_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function makeJoinCode(rand: () => number = Math.random): string {
  let s = '';
  for (let i = 0; i < 6; i++) s += JOIN_CHARS.charAt(Math.floor(rand() * JOIN_CHARS.length));
  return s;
}

export function buildRoundRows(input: CreateRoundInput, ids: { userId: string; roundId: string; playerIds: string[]; joinCode: string }) {
  const { userId, roundId, playerIds, joinCode } = ids;
  const idMap = new Map<string, string>();
  input.players.forEach((p, i) => { if (p.localId) idMap.set(p.localId, playerIds[i]); });
  const games = remapTeamPlayerIds(input.games, idMap);
  const stableford = games.find(g => g.type === 'stableford');
  const round = {
    id: roundId,
    created_by: userId,
    join_code: joinCode,
    course_name: input.courseName,
    course_id: input.courseId || null,
    holes: input.holes,
    stroke_play: input.strokePlay,
    match_play: input.matchPlay,
    stableford: !!stableford,
    modified_stableford: stableford?.modifiedStableford || false,
    stakes: input.stakes || null,
    slope: input.slope || null,
    rating: input.rating || null,
    handicap_mode: input.handicapMode || 'auto',
    games,
    teams: games.find(g => g.type === 'bestball')?.teams || null,
    hole_info: input.holeInfo,
    tee_sets: input.teeSets || null,
    mixed_tees: input.mixedTees || false,
    status: 'active',
  };
  const players = input.players.map((p, index) => ({
    id: playerIds[index],
    round_id: roundId,
    name: p.name,
    handicap: p.handicap || null,
    manual_strokes: p.manualStrokes ?? 0,
    team_id: p.teamId || null,
    order_index: index,
    profile_id: index === 0 && !p.isGhost ? userId : (p.profileId || null),
    is_ghost: p.isGhost ?? false,
    tee_set_id: p.teeSetId || null,
  }));
  const slope = input.slope ?? 113;
  const ghostScores = input.players.flatMap((p, i) => {
    if (!p.isGhost) return [];
    const strokes = getStrokesPerHole(p.handicap ? calculatePlayingHandicap(p.handicap, slope, input.holes) : 0, input.holeInfo);
    return input.holeInfo.map(h => ({ round_id: roundId, player_id: playerIds[i], hole_number: h.number, strokes: h.par + (strokes.get(h.number) ?? 0) }));
  });
  const inviteeProfileIds = input.players.slice(1).filter(p => p.profileId && !p.isGhost).map(p => p.profileId as string);
  return { round, players, ghostScores, inviteeProfileIds, games };
}

export function isAuthErrorLike(e: unknown): boolean {
  const o = (e ?? {}) as { code?: string; message?: string };
  const m = (o.message ?? '').toLowerCase();
  return o.code === '401' || m.includes('jwt') || m.includes('auth');
}
