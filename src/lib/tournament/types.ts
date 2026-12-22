/**
 * Tournaments: one event across several groups (rounds), and optionally several
 * days, with one leaderboard and one pot. Each group plays an ordinary round
 * (its own games and settle-up); the tournament only reads those rounds' scores.
 */
export type TournamentFormat = 'gross' | 'net' | 'stableford';

export interface TournamentSettings {
  format: TournamentFormat;
  /** Entry fee per player, in dollars. 0 = no pot. */
  entryFee: number;
  /** Share of the pot paid to each finishing place, e.g. [0.5, 0.3, 0.2]. Sums to 1. */
  payouts: number[];
  /** How ties for a paid place are settled once the tournament is final. Default share. */
  tiebreak?: 'countback' | 'share';
  /** Apply the tiebreak (only when every card is finished). */
  final?: boolean;
}

/** One player's card in one round of the tournament. */
export interface TournamentCard {
  /** Same entrant across days: profile id when they have the app, else a name key. */
  entrantKey: string;
  name: string;
  roundId: string;
  /** Par per hole, index 0 = hole 1. */
  pars: number[];
  /** Gross score per hole; null = not played yet. */
  gross: (number | null)[];
  /** Handicap strokes received per hole (negative for plus handicaps). */
  strokes: number[];
  /** Stroke index per hole (1 = hardest), for team handicaps. */
  si?: number[];
  /** Handicap index the player played off (for flights and pairings). */
  handicap?: number;
  /** Seat in the group (0-based), for pairs within a group. */
  seat?: number;
  /** Day the round was played (YYYY-MM-DD), for skins by day. */
  day?: string;
}

export interface Standing {
  entrantKey: string;
  name: string;
  /** "1", "T2", ... ("" until a hole is played). */
  position: string;
  place: number | null;
  holesPlayed: number;
  gross: number;
  net: number;
  /** Relative to par of the holes played: gross or net per format. Stableford: 0. */
  toPar: number;
  points: number;
  /** What the leaderboard ranks on (lower is better, Stableford negated). */
  rankValue: number;
  payout: number;
  /** Countback (back 9, last 6, last 3, last hole), lower is better; set when the tiebreak applied. */
  countback?: number[];
}
