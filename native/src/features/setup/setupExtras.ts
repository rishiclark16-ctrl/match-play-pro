/**
 * Manual-setup options beyond the basic toggles: best-ball teams, mixed tees,
 * handicap mode (auto / manual strokes), front or back nine, net or gross,
 * Wolf blind multiplier. Pure; applied on top of setupModel's toCreateInput.
 * Web: src/pages/NewRound.tsx + PlayersStep + FormatStep (keep in step).
 */
import { calculatePlayingHandicap } from '@/lib/handicapUtils';
import { holeInfoFor, type CourseTee } from '@/lib/roundPlan/buildDraft';
import type { GameConfig, TeeSet, Team } from '@/types/golf';
import type { CreateRoundInput } from '../../data/createRoundRows';
import type { SetupState } from './setupModel';

export interface SetupExtras {
  /** Player key -> best-ball team ('A' | 'B'). Empty = default split. */
  bestBallTeam: Record<string, 'A' | 'B'>;
  mixedTees: boolean;
  /** Player key -> tee name (mixed tees only). */
  playerTee: Record<string, string>;
  handicapMode: 'auto' | 'manual';
  /** Player key -> strokes given (manual mode). */
  manualStrokes: Record<string, number>;
  nine: 'front' | 'back';
  net: boolean;
  blindWolfMultiplier: 2 | 3;
}

export const DEFAULT_EXTRAS: SetupExtras = {
  bestBallTeam: {}, mixedTees: false, playerTee: {}, handicapMode: 'auto', manualStrokes: {}, nine: 'front', net: true, blindWolfMultiplier: 2,
};

const TEAM_COLORS = { A: '#14532D', B: '#B42318' } as const;

/** Best-ball teams from picks; unpicked players fill the smaller team in seat order. */
export function bestBallTeams(players: { key: string }[], picks: Record<string, 'A' | 'B'>): Team[] {
  const a: string[] = []; const b: string[] = [];
  players.forEach(p => { if (picks[p.key] === 'A') a.push(p.key); else if (picks[p.key] === 'B') b.push(p.key); });
  players.forEach(p => { if (!picks[p.key]) (a.length <= b.length ? a : b).push(p.key); });
  return [
    { id: 'team-a', name: 'Team A', playerIds: a, color: TEAM_COLORS.A },
    { id: 'team-b', name: 'Team B', playerIds: b, color: TEAM_COLORS.B },
  ];
}

export function teeToTeeSet(t: CourseTee): TeeSet {
  const par = t.holes?.length ? t.holes.reduce((n, h) => n + h.par, 0) : 72;
  return { id: t.tee_name.toLowerCase(), name: t.tee_name, gender: 'unisex', slope: t.slope_rating ?? 113, courseRating: t.course_rating ?? par, par };
}

/** Playing handicap shown beside a player (auto mode), or null with no index. */
export function playingHandicapFor(handicap: number | null, tee: CourseTee | null, holes: 9 | 18): number | null {
  if (handicap == null) return null;
  const set = tee ? teeToTeeSet(tee) : null;
  return calculatePlayingHandicap(handicap, set?.slope ?? 113, holes, set?.courseRating, set?.par);
}

export function extrasProblem(s: SetupState, x: SetupExtras): string | null {
  if (s.games.bestball.on && s.players.length >= 2) {
    const [a, b] = bestBallTeams(s.players, x.bestBallTeam);
    if (!a.playerIds.length || !b.playerIds.length) return 'Each best-ball team needs a player';
  }
  return null;
}

/** Applies the extras to a CreateRoundInput built by setupModel.toCreateInput. */
export function applyExtras(input: CreateRoundInput, s: SetupState, x: SetupExtras, tees: CourseTee[]): CreateRoundInput {
  let games: GameConfig[] = input.games.map(g => {
    let out: GameConfig = { ...g, useNet: x.net };
    if (g.type === 'wolf') out = { ...out, blindWolfMultiplier: x.blindWolfMultiplier };
    return out;
  });
  const bbTeams = s.games.bestball.on && s.players.length >= 2 ? bestBallTeams(s.players, x.bestBallTeam) : null;
  if (bbTeams) games = games.map(g => (g.type === 'bestball' ? { ...g, teams: bbTeams } : g));

  const holeInfo = input.holes === 9 ? holeInfoFor(s.tee, 9, x.nine) : input.holeInfo;
  const teeSets = x.mixedTees ? tees.map(teeToTeeSet) : undefined;
  const players = input.players.map(p => {
    const key = p.localId ?? '';
    const teeName = x.mixedTees ? (x.playerTee[key] ?? s.tee?.tee_name) : undefined;
    return {
      ...p,
      teamId: bbTeams ? bbTeams.find(t => t.playerIds.includes(key))?.id : p.teamId,
      teeSetId: teeName ? teeName.toLowerCase() : undefined,
      manualStrokes: x.handicapMode === 'manual' ? (x.manualStrokes[key] ?? 0) : undefined,
    };
  });
  return { ...input, games, holeInfo, handicapMode: x.handicapMode, mixedTees: x.mixedTees, teeSets, players };
}
