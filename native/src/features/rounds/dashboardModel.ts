/**
 * Pure: a finished round's scorecard grid + money per player, money from
 * computeRoundMoney (same as settle-up and every other screen).
 */
import { computeRoundMoney } from '../../engine';
import type { RoundData } from '../../data/contracts';

export interface DashRow { id: string; name: string; short: string; cells: (number | null)[]; out: number | null; in: number | null; total: number; money: number }
export interface HoleTotals { cells: (number | null)[]; out: number | null; in: number | null; total: number | null }
export interface Dashboard {
  courseName: string; holes: number[]; pars: number[]; parOut: number; parIn: number | null; parTotal: number;
  /** Null when the course has no yardages / handicap indexes. */
  yards: HoleTotals | null; handicaps: (number | null)[] | null;
  rows: DashRow[]; complete: boolean;
}

/** "Jack Turner" → "Jack T." so the name column stays fixed width. */
export const shortName = (n: string) => { const [a, b] = n.trim().split(/\s+/); return b ? `${a} ${b[0]}.` : a; };

const sum = (xs: (number | null)[]) => xs.some(x => x != null) ? xs.reduce<number>((s, x) => s + (x ?? 0), 0) : null;

export function buildDashboard(data: RoundData): Dashboard {
  const n = data.round.holes || data.round.holeInfo.length || 18;
  const holes = Array.from({ length: n }, (_, i) => i + 1);
  const parOf = new Map(data.round.holeInfo.map(h => [h.number, h.par]));
  const pars = holes.map(h => parOf.get(h) ?? 4);
  const split = n === 18;
  const m = computeRoundMoney({ round: data.round, players: data.players, scores: data.scores, presses: data.presses, propBets: data.propBets });
  const rows = data.players.filter(p => !p.isGhost).map(p => {
    const byHole = new Map(data.scores.filter(s => s.playerId === p.id).map(s => [s.holeNumber, s.strokes]));
    const cells = holes.map(h => byHole.get(h) ?? null);
    return {
      id: p.id, name: p.name, short: shortName(p.name), cells,
      out: split ? sum(cells.slice(0, 9)) : null, in: split ? sum(cells.slice(9)) : null,
      total: cells.reduce<number>((s, x) => s + (x ?? 0), 0), money: m.totals.get(p.id) ?? 0,
    };
  });
  const parTotal = pars.reduce((a, b) => a + b, 0);
  const info = new Map(data.round.holeInfo.map(h => [h.number, h]));
  const yardCells = holes.map(h => info.get(h)?.yardage ?? null);
  const hcpCells = holes.map(h => info.get(h)?.handicap ?? null);
  const yards = yardCells.some(y => y != null)
    ? { cells: yardCells, out: split ? sum(yardCells.slice(0, 9)) : null, in: split ? sum(yardCells.slice(9)) : null, total: sum(yardCells) }
    : null;
  return {
    courseName: data.round.courseName, holes, pars,
    parOut: split ? pars.slice(0, 9).reduce((a, b) => a + b, 0) : parTotal, parIn: split ? pars.slice(9).reduce((a, b) => a + b, 0) : null,
    parTotal, yards, handicaps: hcpCells.some(h => h != null) ? hcpCells : null, rows, complete: data.round.status === 'complete',
  };
}
