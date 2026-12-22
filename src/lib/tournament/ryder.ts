import type { TournamentCard } from './types';
import { allocateStrokes } from './handicap';

export type Side = 'A' | 'B';
export interface RyderMatch {
  roundId: string;
  a: string[]; b: string[];
  aNames: string[]; bNames: string[];
  /** Holes up for side A (negative = B up). */
  up: number;
  thru: number;
  holes: number;
  /** "A", "B", "halved" once decided (closed out or all holes played), else null. */
  result: Side | 'halved' | null;
  /** "2 UP", "3&2", "AS", "Halved". */
  status: string;
}

/**
 * Ryder Cup: in every group, side A's players play side B's: one each = singles,
 * two each = four-ball (best net ball). Net strokes come off the lowest
 * handicap in the match, like a real match. Win 1 point, halve ½.
 */
export function ryderMatches(cards: TournamentCard[], sides: Record<string, Side>, net: boolean): RyderMatch[] {
  const byRound = new Map<string, TournamentCard[]>();
  for (const c of cards) byRound.set(c.roundId, [...(byRound.get(c.roundId) ?? []), c]);
  const out: RyderMatch[] = [];
  for (const [roundId, list] of byRound) {
    const A = list.filter(c => sides[c.entrantKey] === 'A').sort((x, y) => (x.seat ?? 0) - (y.seat ?? 0));
    const B = list.filter(c => sides[c.entrantKey] === 'B').sort((x, y) => (x.seat ?? 0) - (y.seat ?? 0));
    const pairs: [TournamentCard[], TournamentCard[]][] = [];
    if (A.length >= 2 && B.length >= 2 && A.length === B.length && A.length % 2 === 0) {
      for (let i = 0; i < A.length; i += 2) pairs.push([A.slice(i, i + 2), B.slice(i, i + 2)]);
    } else {
      for (let i = 0; i < Math.min(A.length, B.length); i++) pairs.push([[A[i]], [B[i]]]);
    }
    for (const [a, b] of pairs) out.push(scoreMatch(roundId, a, b, net));
  }
  return out;
}

function scoreMatch(roundId: string, a: TournamentCard[], b: TournamentCard[], net: boolean): RyderMatch {
  const all = [...a, ...b];
  const holes = Math.min(...all.map(c => c.pars.length));
  // Off the low man: everyone's strokes minus the lowest total, per hole.
  const totals = all.map(c => c.strokes.reduce((s, x) => s + x, 0));
  const low = Math.min(...totals);
  const diff = new Map(all.map((c, i) => [c, net ? allocateStrokes(totals[i] - low, c.si ?? c.pars.map((_, k) => k + 1)) : []]));
  const off = (c: TournamentCard, h: number) => diff.get(c)?.[h] ?? 0;
  const best = (side: TournamentCard[], h: number) => Math.min(...side.map(c => (c.gross[h] as number) - off(c, h)));
  let up = 0, thru = 0, result: RyderMatch['result'] = null;
  for (let h = 0; h < holes; h++) {
    if (all.some(c => c.gross[h] == null || (c.gross[h] as number) <= 0)) break;
    const x = best(a, h), y = best(b, h);
    if (x < y) up++; else if (y < x) up--;
    thru = h + 1;
    if (Math.abs(up) > holes - thru) { result = up > 0 ? 'A' : 'B'; break; }
  }
  if (!result && thru === holes) result = up === 0 ? 'halved' : up > 0 ? 'A' : 'B';
  const left = holes - thru;
  const status = result === 'halved' ? 'Halved'
    : result && left > 0 ? `${Math.abs(up)}&${left}`
    : up === 0 ? (thru ? 'AS' : '–') : `${Math.abs(up)} UP`;
  return { roundId, a: a.map(c => c.entrantKey), b: b.map(c => c.entrantKey), aNames: a.map(c => c.name), bNames: b.map(c => c.name), up, thru, holes, result, status };
}

/** Points per side: decided matches, plus where it stands if the live matches ended now. */
export function ryderPoints(matches: RyderMatch[]): { a: number; b: number; projectedA: number; projectedB: number; toWin: number } {
  let a = 0, b = 0, pa = 0, pb = 0;
  for (const m of matches) {
    const r = m.result ?? (m.thru ? (m.up > 0 ? 'A' : m.up < 0 ? 'B' : 'halved') : null);
    if (m.result === 'A') a++; else if (m.result === 'B') b++; else if (m.result === 'halved') { a += 0.5; b += 0.5; }
    if (r === 'A') pa++; else if (r === 'B') pb++; else if (r === 'halved') { pa += 0.5; pb += 0.5; }
  }
  return { a, b, projectedA: pa, projectedB: pb, toWin: matches.length / 2 + 0.5 };
}
