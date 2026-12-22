/**
 * Pure scorecard calculations. No React, no RN: tested with `bun test native/src/features`.
 * Money always comes from computeRoundMoney (same as web, watch and settle-up).
 */
import {
  computeRoundMoney, formatMoney, lastHoleOf, liveMoneyThroughHole, resumeHole, scoreMarkKindOf,
} from './engineBits';
import type { RoundData } from '../../data/contracts';
import type { MoneyBreakdown, PlayerWithScores } from '../../engine';

export type MarkKind = 'eagle' | 'birdie' | 'par' | 'bogey' | 'double';

export interface PlayerRow {
  id: string;
  name: string;
  /** Handicap strokes on this hole (dots). */
  strokes: number;
  score: number | null;
  mark: MarkKind | null;
  /** Gross to par over the holes this player has scored, e.g. "+3", "E", "–1". */
  toPar: string;
  thru: number;
}

export interface HoleView {
  hole: number; par: number; yards?: number; si?: number; totalHoles: number;
  rows: PlayerRow[]; complete: boolean;
}

export const MIN_STROKES = 1;
export const MAX_STROKES = 15;

export function totalHolesOf(data: RoundData): number { return lastHoleOf(data.round); }

export function openingHole(data: RoundData): number {
  return resumeHole(data.scores, data.players.length, totalHolesOf(data));
}

export function formatToPar(n: number): string {
  if (n === 0) return 'E';
  return n > 0 ? `+${n}` : `−${Math.abs(n)}`;
}

/** The first tap on an empty score starts at net par (par + strokes received). */
export function firstScore(par: number, strokesReceived: number): number {
  return Math.min(MAX_STROKES, par + strokesReceived);
}

/**
 * Stepper: empty + "+" = par (gross, like web PlayerCard); empty + "−" stays empty; "−" below 1 clears the score.
 * Returns null for "no score".
 */
export function stepScore(current: number | null, delta: 1 | -1, par: number, strokesReceived: number): number | null {
  void strokesReceived; // kept in the signature; first tap is gross par
  if (current == null) return delta === 1 ? Math.min(MAX_STROKES, par) : null;
  if (delta === -1 && current <= MIN_STROKES) return null;
  return Math.min(MAX_STROKES, current + delta);
}

export function holeView(data: RoundData, hole: number, players?: PlayerWithScores[]): HoleView {
  const info = data.round.holeInfo.find(h => h.number === hole);
  const par = info?.par ?? 4;
  const withStrokes = players ?? computeRoundMoney({ round: data.round, players: data.players, scores: data.scores, propBets: data.propBets, presses: data.presses }).players;
  const parOf = new Map(data.round.holeInfo.map(h => [h.number, h.par]));
  const rows = data.players.map(p => {
    const pw = withStrokes.find(x => x.id === p.id);
    const mine = data.scores.filter(s => s.playerId === p.id && s.strokes != null);
    const s = mine.find(x => x.holeNumber === hole);
    const toPar = mine.reduce((sum, x) => sum + (x.strokes - (parOf.get(x.holeNumber) ?? 4)), 0);
    return {
      id: p.id, name: p.name,
      strokes: pw?.strokesPerHole?.get(hole) ?? 0,
      score: s ? s.strokes : null,
      mark: s ? scoreMarkKindOf(s.strokes - par) : null,
      toPar: mine.length ? formatToPar(toPar) : '–',
      thru: mine.length,
    };
  });
  return {
    hole, par, yards: info?.yardage, si: info?.handicap, totalHoles: totalHolesOf(data),
    rows, complete: rows.every(r => r.score != null),
  };
}

export interface MoneyLine { game: string; amount: number }
export interface MoneyPlayer { id: string; name: string; total: number; label: string; lines: MoneyLine[] }
export interface LiveMoney { throughHole: number; final: boolean; players: MoneyPlayer[] }

const GAME_LABEL: Record<string, string> = {
  skins: 'Skins', nassau: 'Nassau', match: 'Match', wolf: 'Wolf', vegas: 'Vegas', nines: 'Nines',
  defender: 'Defender', sixes: 'Sixes', houseGame: 'House game', custom: 'Custom game', propBets: 'Side bets',
};

/** Live money for the strip and the breakdown sheet. */
export function liveMoney(data: RoundData, viewedHole: number): LiveMoney {
  const total = totalHolesOf(data);
  const through = liveMoneyThroughHole(data.scores, viewedHole, total);
  const m = computeRoundMoney({
    round: data.round, players: data.players, scores: data.scores,
    presses: data.presses, propBets: data.propBets, throughHole: through,
  });
  return {
    throughHole: m.throughHole, final: m.final,
    players: data.players.map(p => {
      const t = m.totals.get(p.id) ?? 0;
      const b: Partial<MoneyBreakdown> = m.breakdown.get(p.id) ?? {};
      const lines = Object.entries(b)
        .filter(([k, v]) => k !== 'total' && Math.abs(v as number) > 0.004)
        .map(([k, v]) => ({ game: GAME_LABEL[k] ?? k, amount: v as number }));
      return { id: p.id, name: p.name, total: t, label: formatMoney(t), lines };
    }),
  };
}

export function shortName(name: string): string {
  const [first, ...rest] = name.trim().split(/\s+/);
  return rest.length ? `${first} ${rest[rest.length - 1][0]}.` : first;
}
