import type { GameSpec } from '@/lib/games/custom/types';
export interface Course {
  id: string;
  name: string;
  location?: string;
  holes: HoleInfo[];
  slope?: number;
  rating?: number;
  isUserCreated?: boolean;
  createdAt: Date;
}

// Team for Best Ball format
export interface Team {
  id: string;
  name: string;
  playerIds: string[];
  color: string;  // For visual distinction
}

// Bingo Bango Bongo per-hole result
export interface BingoBangoHoleResult {
  holeNumber: number;
  bingoPlayerId: string | null;  // first ball on green
  bangoPlayerId: string | null;  // closest to pin when all are on green
  bongoPlayerId: string | null;  // first to hole out
}

/**
 * How a two-man team's score on a hole is formed in a team match.
 * best: the better ball counts (four-ball). aggregate: both scores are added
 * ("low total", "combined"). best_and_aggregate: a point for low ball and a point
 * for low total on every hole ("low ball, low total", "two-point game").
 */
export type TeamScoring = 'best' | 'aggregate' | 'best_and_aggregate';
/** match: the stake rides on the whole match. per_hole: the stake is paid per hole (or point) up at the end. */
export type MatchPayout = 'match' | 'per_hole';

// Betting game configuration
export interface GameConfig {
  id: string;
  type: 'skins' | 'nassau' | 'match' | 'stableford' | 'bestball' | 'wolf' | 'vegas' | 'nines' | 'defender' | 'sixes' | 'house' | 'custom';
  stakes: number;
  carryover?: boolean;           // Skins/Wolf: ties carry to next hole
  autoPress?: boolean;           // Nassau: auto-press when 2 down
  modifiedStableford?: boolean;  // Stableford: modified scoring (negative points)
  teams?: Team[];                // Best Ball: team assignments
  matchPlayFormat?: 'singles' | 'fourball'; // Match Play: singles (2p) or fourball (3-4p teams)
  matchPlayTeams?: Team[];       // Match Play fourball: team assignments
  teamScoring?: TeamScoring;     // Match Play fourball: how a team's hole score is formed (default best)
  matchPayout?: MatchPayout;     // Match Play fourball: stake on the match (default) or per hole/point up
  spec?: GameSpec;               // Custom game (type === 'custom'): the rule set, scored by lib/games/custom
  useNet?: boolean;              // Use handicap strokes for this game
  /**
   * Which scoring rules the game was set up under (lib/games/rules.ts). Stamped when a
   * round is created. Missing = before 3.10: the game keeps the rules it was played
   * with, so finished rounds never change.
   */
  rules?: number;
  nassauScoring?: 'holes' | 'strokes'; // Nassau: won on holes (default) or total strokes
  strokesFrom?: 'low' | 'full';  // Off the low player, or everyone's full handicap (default depends on the game)
  handicapPct?: number;          // Share of handicap strokes played, default 100
  netBirdies?: boolean;          // Birdie bonuses and Vegas flips use net birdies (default gross)
  sixesPayout?: 'segment' | 'per_hole'; // Sixes: one bet per six holes (default) or per hole up
  blindWolfMultiplier?: number;  // Wolf: Blind Wolf point multiplier (default 2x)
  wolfResults?: WolfHoleResult[]; // Wolf: Results for each hole (derived from wolfPicks + scores when picks exist)
  wolfPicks?: WolfPick[];        // Wolf: the pick the scorekeeper recorded on each hole (source of truth)
  // House Game extras (type === 'house' only)
  activePrimitives?: Array<{ id: string; value: string | number | boolean | null }>;
  houseGameId?: string;
  bbbResults?: BingoBangoHoleResult[]; // House Game: Bingo Bango Bongo results
}

/**
 * The wolf's decision on one hole, as recorded on the scorecard.
 * partnerId null = lone wolf; isBlindWolf = lone wolf declared before any tee shot.
 * wolfId is who was the wolf when the pick was made (it stands even if a later score
 * correction would change the 17-18 catch-up wolf: that's what was played).
 */
export interface WolfPick {
  holeNumber: number;
  wolfId: string;
  partnerId: string | null;
  isBlindWolf: boolean;
}

// Wolf hole result (imported from wolf.ts but defined here for type)
export interface WolfHoleResult {
  holeNumber: number;
  wolfId: string;
  partnerId: string | null;
  isBlindWolf: boolean;
  winningTeam: 'wolf' | 'hunters' | 'push';
  points: number;
}

// Stableford point values
export interface StablefordPoints {
  albatross: number;   // -3 = 5 pts (or 8 modified)
  eagle: number;       // -2 = 4 pts (or 5 modified)
  birdie: number;      // -1 = 3 pts
  par: number;         // 0 = 2 pts
  bogey: number;       // +1 = 1 pt
  doubleBogey: number; // +2 = 0 pts
  worse: number;       // +3 or worse = 0 pts (or negative in modified)
}

// Best Ball hole result
export interface BestBallHoleResult {
  holeNumber: number;
  teamScores: { teamId: string; bestScore: number; contributorId: string }[];
  winningTeamId: string | null;
}

// Skins game tracking
export interface SkinResult {
  holeNumber: number;
  winnerId: string | null;  // null = carried over
  value: number;            // skins this hole is worth
}

// Nassau press tracking
export interface Press {
  id: string;
  startHole: number;
  initiatedBy?: string;
  stakes: number;
  status: 'active' | 'won' | 'lost' | 'pushed';
}

// Settlement for final payouts
export interface Settlement {
  fromPlayerId: string;
  fromPlayerName: string;
  toPlayerId: string;
  toPlayerName: string;
  amount: number;
  description: string;
}

export interface TeeSet {
  id: string;      // e.g. 'blue', 'red', 'white', 'gold'
  name: string;    // e.g. 'Blue', 'Red'
  gender: 'mens' | 'womens' | 'unisex';
  slope: number;       // 55–155
  courseRating: number;
  par: number;
}

export interface HoleInfo {
  number: number;
  par: number;
  handicap?: number;
  yardage?: number;
}

export interface Round {
  id: string;
  courseId: string;
  courseName: string;
  holes: 9 | 18;
  strokePlay: boolean;
  matchPlay: boolean;
  stakes?: number;
  status: 'active' | 'complete';
  createdBy?: string | null;   // profile id of the round's host (rounds.created_by)
  createdAt: Date;
  joinCode: string;
  holeInfo: HoleInfo[];
  // Course rating info for handicap calculations
  slope?: number;
  rating?: number;
  // Handicap mode: 'auto' uses handicap indexes, 'manual' uses manually entered strokes
  handicapMode?: 'auto' | 'manual';
  // Betting games
  games: GameConfig[];
  presses: Press[];
  // Mixed tees support
  teeSets?: TeeSet[];
  mixedTees?: boolean;
}

export interface Player {
  id: string;
  roundId: string;
  name: string;
  handicap?: number;
  orderIndex: number;
  profileId?: string;
  avatarUrl?: string;
  // Manual strokes received (for manual handicap mode)
  manualStrokes?: number;
  // Ghost player: receives net-par scores automatically, no real account
  isGhost?: boolean;
  // Mixed tees: which tee set this player is playing from
  teeSetId?: string;
}

export interface Score {
  id: string;
  roundId: string;
  playerId: string;
  holeNumber: number;
  strokes: number;
}

export interface PlayerWithScores extends Player {
  scores: Score[];
  totalStrokes: number;
  totalRelativeToPar: number;
  holesPlayed: number;
  // Net score calculations (handicap-adjusted)
  playingHandicap?: number;
  /** Course handicap before rounding. Percentages apply to this (docs/scoring-rules.md, rule 6). */
  exactHandicap?: number;
  totalNetStrokes?: number;
  netRelativeToPar?: number;
  strokesPerHole?: Map<number, number>;
  // Manual strokes received (for manual handicap mode)
  manualStrokes?: number;
}

export type ScoreType = 'ace' | 'albatross' | 'eagle' | 'birdie' | 'par' | 'bogey' | 'double' | 'triple' | 'worse';

export function getScoreType(strokes: number, par: number): ScoreType {
  const diff = strokes - par;
  
  if (strokes === 1) return 'ace';
  if (diff <= -3) return 'albatross';
  if (diff === -2) return 'eagle';
  if (diff === -1) return 'birdie';
  if (diff === 0) return 'par';
  if (diff === 1) return 'bogey';
  if (diff === 2) return 'double';
  if (diff === 3) return 'triple';
  return 'worse';
}

export function getScoreLabel(strokes: number, par: number): string {
  const type = getScoreType(strokes, par);
  const labels: Record<ScoreType, string> = {
    ace: 'Ace!',
    albatross: 'Albatross',
    eagle: 'Eagle',
    birdie: 'Birdie',
    par: 'Par',
    bogey: 'Bogey',
    double: 'Double',
    triple: 'Triple',
    worse: `+${strokes - par}`,
  };
  return labels[type];
}

export function getScoreColor(strokes: number, par: number): string {
  const diff = strokes - par;
  if (diff <= -1) return 'text-success';
  if (diff === 0) return 'text-foreground';
  if (diff === 1) return 'text-warning';
  return 'text-danger';
}

export function formatRelativeToPar(relativeToPar: number): string {
  if (relativeToPar === 0) return 'E';
  if (relativeToPar > 0) return `+${relativeToPar}`;
  return `${relativeToPar}`;
}

export function generateJoinCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

export function generateId(): string {
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
}
