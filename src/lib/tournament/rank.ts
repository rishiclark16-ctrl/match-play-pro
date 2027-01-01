import type { Standing } from './types';
import { payoutsFor } from './leaderboard';

/**
 * Orders standings, sets positions ("1", "T2") and pays the pot. With a countback
 * (only once the tournament is final) ties are broken on back 9, last 6, last 3,
 * last hole; players still level share.
 */
export function rankAndPay(list: Standing[], pot: number, shares: number[], useCountback: boolean): Standing[] {
  const cb = (s: Standing) => (useCountback ? s.countback ?? [] : []);
  const cmp = (a: Standing, b: Standing) => {
    if (a.rankValue !== b.rankValue) return a.rankValue - b.rankValue;
    const x = cb(a), y = cb(b);
    for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
    return 0;
  };
  const started = list.filter(s => s.holesPlayed > 0).sort((a, b) => cmp(a, b) || a.name.localeCompare(b.name));
  const waiting = list.filter(s => s.holesPlayed === 0).sort((a, b) => a.name.localeCompare(b.name));
  started.forEach((s, i) => {
    const first = started.findIndex(o => cmp(o, s) === 0);
    s.place = first + 1;
    const tied = started.some((o, j) => j !== i && cmp(o, s) === 0);
    s.position = `${tied ? 'T' : ''}${s.place}`;
  });
  waiting.forEach(s => { s.place = null; s.position = ''; });
  const ranked = [...started, ...waiting];
  ranked.forEach(s => { s.payout = 0; });
  if (pot > 0) payoutsFor(ranked, pot, shares).forEach((p, i) => { ranked[i].payout = p; });
  return ranked;
}

/**
 * Countback values for one 18- or 9-hole card in hole order (lower is better):
 * sum over the back half, last 6, last 3, last hole. Per-hole values are already
 * "lower is better" (to par, or negated Stableford points).
 */
export function countbackOf(perHole: number[]): number[] {
  const n = perHole.length;
  const tail = (k: number) => perHole.slice(Math.max(0, n - k)).reduce((a, b) => a + b, 0);
  return [tail(Math.ceil(n / 2)), tail(Math.min(6, n)), tail(Math.min(3, n)), tail(1)];
}
