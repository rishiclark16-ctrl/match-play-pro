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
}
