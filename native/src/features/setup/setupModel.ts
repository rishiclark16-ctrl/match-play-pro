/**
 * Pure model for manual round setup (/new-round). Native port of the web flow in
 * src/pages/NewRound.tsx + components/golf/FormatStep (keep in step): player-count
 * gates, Pro gating, then the shared buildGamesFromToggles builds games[].
 */
import { buildGamesFromToggles } from '@/lib/buildGamesFromToggles';
import { holeInfoFor, type CourseDetails, type CourseTee } from '@/lib/roundPlan/buildDraft';
import type { GameConfig } from '@/types/golf';
import type { PersonalGameFormat } from '@/types/houseGame';
import type { CreateRoundInput } from '../../data/createRoundRows';
import type { GameType, TierLimits } from '../subscription/model';

export type SetupGame = 'skins' | 'nassau' | 'stableford' | 'bestball' | 'wolf' | 'vegas' | 'nines' | 'defender' | 'sixes';

export interface SetupPlayer {
  key: string;
  name: string;
  handicap: number | null;
  profileId?: string;
}

export interface GameToggle { on: boolean; stakes: string; carryover?: boolean; autoPress?: boolean; modified?: boolean }

export interface SetupState {
  course: CourseDetails | null;
  tee: CourseTee | null;
  holes: 9 | 18;
  players: SetupPlayer[];
  matchPlay: boolean;
  matchStakes: string;
  matchFormat: 'singles' | 'fourball';
  /** Player keys on team A for a fourball match; the rest are team B. */
  teamA: string[];
  teamScoring: NonNullable<GameConfig['teamScoring']>;
  matchPayout: NonNullable<GameConfig['matchPayout']>;
  games: Record<SetupGame, GameToggle>;
  /** A saved AI format to play as a house game (AI Game Builder). */
  format?: PersonalGameFormat | null;
}

export const GAME_INFO: Record<SetupGame, { label: string; rule: string; defaultStake: string }> = {
  skins: { label: 'Skins', rule: 'Low score wins the hole', defaultStake: '2' },
  nassau: { label: 'Nassau', rule: 'Front, back and total', defaultStake: '5' },
  stableford: { label: 'Stableford', rule: 'Points for each hole', defaultStake: '0' },
  bestball: { label: 'Best ball', rule: 'Best score per team', defaultStake: '0' },
  wolf: { label: 'Wolf', rule: '3 or 4 players, rotating wolf', defaultStake: '2' },
  vegas: { label: 'Vegas', rule: '4 players, team scores paired', defaultStake: '1' },
  nines: { label: 'Nines', rule: '3 players, 9 points a hole', defaultStake: '1' },
  defender: { label: 'Defender', rule: '3 or 4 players, one vs the field', defaultStake: '1' },
  sixes: { label: 'Sixes', rule: '4 players, partners change every 6', defaultStake: '1' },
};

export const SETUP_GAMES = Object.keys(GAME_INFO) as SetupGame[];

export function initialSetup(me: SetupPlayer): SetupState {
  const games = Object.fromEntries(SETUP_GAMES.map(g => [g, { on: false, stakes: GAME_INFO[g].defaultStake }])) as Record<SetupGame, GameToggle>;
  games.nassau.autoPress = true;
  return {
    course: null, tee: null, holes: 18, players: [me], matchPlay: false, matchStakes: '10', matchFormat: 'singles',
    teamA: [], teamScoring: 'best', matchPayout: 'match', games,
  };
}

/** Why a game can't be played with this many players (FormatStep's rules), or null. */
export function playerGate(game: SetupGame | 'fourball', n: number): string | null {
  switch (game) {
    case 'vegas': case 'sixes': case 'fourball': return n === 4 ? null : 'Needs exactly 4 players';
    case 'nines': return n === 3 ? null : 'Needs exactly 3 players';
    case 'wolf': case 'defender': return n === 3 || n === 4 ? null : 'Needs 3 or 4 players';
    case 'bestball': return n >= 2 ? null : 'Needs 2 or more players';
    default: return n >= 2 || game === 'stableford' ? null : 'Needs 2 or more players';
  }
}

/** The paywall feature name if this is Pro-only for the user's tier, else null. */
export function proBlock(game: SetupGame | 'match', limits: TierLimits): string | null {
  return (limits.availableGames as readonly GameType[]).includes(game as GameType) ? null : GAME_INFO[game as SetupGame]?.label ?? 'Pro games';
}

export function canAddPlayer(count: number, limits: TierLimits): boolean { return count < limits.maxPlayers; }

export function nassauNote(n: number): string | null {
  return n > 2 ? 'With 3 or more, everyone plays everyone on each bet (no presses).' : null;
}

export function buildSetupGames(s: SetupState, generateId: () => string): GameConfig[] {
  const n = s.players.length;
  const valid = s.players.map(p => ({ id: p.key, name: p.name }));
  const g = s.games;
  const fourball = s.matchFormat === 'fourball' && n === 4;
  const teamB = s.players.map(p => p.key).filter(k => !s.teamA.includes(k));
  const { games } = buildGamesFromToggles({
    validPlayerCount: n, validPlayers: valid,
    matchPlay: s.matchPlay, matchPlayFormat: fourball ? 'fourball' : 'singles',
    matchPlayTeamA: fourball ? s.teamA : [], matchPlayTeamB: fourball ? teamB : [],
    teamMatchOptions: { teamScoring: s.teamScoring, matchPayout: s.matchPayout },
    stakes: s.matchStakes,
    skinsEnabled: g.skins.on, skinsStakes: g.skins.stakes, skinsCarryover: !!g.skins.carryover,
    nassauEnabled: g.nassau.on, nassauStakes: g.nassau.stakes, nassauAutoPress: !!g.nassau.autoPress,
    stablefordEnabled: g.stableford.on, stablefordModified: !!g.stableford.modified,
    bestBallEnabled: g.bestball.on, bestBallTeams: [],
    wolfEnabled: g.wolf.on, wolfStakes: g.wolf.stakes, wolfCarryover: !!g.wolf.carryover,
    vegasEnabled: g.vegas.on, vegasStakes: g.vegas.stakes, vegasCarryover: !!g.vegas.carryover,
    ninesEnabled: g.nines.on, ninesStakes: g.nines.stakes,
    defenderEnabled: g.defender.on, defenderStakes: g.defender.stakes,
    sixesEnabled: g.sixes.on, sixesStakes: g.sixes.stakes,
    houseGame: null, houseGameEnabled: false, selectedPersonalFormat: s.format ?? null,
    holeCount: s.holes, generateId,
  });
  // Manual setup plays every game net, like the voice builder (games/net.ts gameIsNet).
  return games.map(x => ({ ...x, useNet: true }));
}

export function setupProblem(s: SetupState): string | null {
  if (!s.course) return 'Pick a course';
  if (s.players.some(p => !p.name.trim())) return 'Every player needs a name';
  if (s.matchFormat === 'fourball' && s.matchPlay && s.players.length === 4 && s.teamA.length !== 2) return 'Pick two partners for the team match';
  return null;
}

export function courseLabel(s: SetupState): string {
  if (!s.course) return '';
  const name = s.course.club_name || s.course.course_name || '';
  return s.tee ? `${name} (${s.tee.tee_name})` : name;
}

export function toCreateInput(s: SetupState, courseId: string, generateId: () => string): CreateRoundInput {
  const games = buildSetupGames(s, generateId);
  const match = games.find(x => x.type === 'match');
  const bestball = games.find(x => x.type === 'bestball');
  const cardHoles = s.tee?.holes?.length ?? 18;
  const holes: 9 | 18 = cardHoles === 9 ? 9 : s.holes;
  return {
    courseId,
    courseName: courseLabel(s),
    holes,
    holeInfo: holeInfoFor(s.tee, holes, null),
    strokePlay: true,
    matchPlay: !!match,
    stakes: match?.stakes,
    slope: s.tee?.slope_rating ?? undefined,
    rating: s.tee?.course_rating ?? undefined,
    handicapMode: 'auto',
    games,
    players: s.players.map(p => ({
      localId: p.key, name: p.name.trim(), handicap: p.handicap ?? undefined, profileId: p.profileId,
      teamId: bestball?.teams?.find(t => t.playerIds.includes(p.key))?.id,
    })),
  };
}

export function guestCount(s: SetupState): number { return s.players.slice(1).filter(p => !p.profileId).length; }
