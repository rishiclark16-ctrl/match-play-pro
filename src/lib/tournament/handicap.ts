/** Strokes per hole for a playing handicap, by stroke index (1 = hardest). Plus handicaps give strokes back from the easiest holes. */
export function allocateStrokes(handicap: number, si: number[]): number[] {
  const n = si.length;
  const out = si.map(() => 0);
  if (!n || !handicap) return out;
  // Rank holes by stroke index so a 9-hole card with SI 1,3,5… still works.
  const order = si.map((s, i) => ({ s: s || i + 1, i })).sort((a, b) => a.s - b.s).map(x => x.i);
  const abs = Math.abs(Math.round(handicap));
  const sign = handicap < 0 ? -1 : 1;
  const seq = sign > 0 ? order : [...order].reverse();
  for (let k = 0; k < abs; k++) out[seq[k % n]] += sign;
  return out;
}

/** The tournament's allowance and cap applied to a playing handicap. */
export function adjustHandicap(playing: number, pct: number, cap: number | null): number {
  const capped = cap != null ? Math.min(playing, cap) : playing;
  return Math.round(capped * pct);
}

/**
 * Team handicap for a scramble, from members' playing handicaps (USGA-style
 * allowances): 2 players 35% low + 15% high; 3: 20/15/10; 4: 25/20/15/10.
 */
export function scrambleHandicap(playing: number[]): number {
  const h = [...playing].sort((a, b) => a - b);
  const pct = h.length >= 4 ? [0.25, 0.2, 0.15, 0.1] : h.length === 3 ? [0.2, 0.15, 0.1] : h.length === 2 ? [0.35, 0.15] : [1];
  return Math.round(h.slice(0, pct.length).reduce((s, x, i) => s + x * pct[i], 0));
}
