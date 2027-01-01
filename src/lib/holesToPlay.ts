import type { HoleInfo } from '@/types/golf';

/**
 * The card for the round. Eighteen holes on a nine-hole course is the nine played twice:
 * holes 10-18 repeat 1-9. Strokes go out in the usual order, so the first time round
 * takes the odd stroke indexes and the second the even ones.
 */
export function holesToPlay(holes: HoleInfo[], count: 9 | 18): HoleInfo[] {
  if (count !== 18 || holes.length !== 9) return holes.slice(0, count);
  const rank = new Map([...holes].sort((a, b) => (a.handicap ?? a.number) - (b.handicap ?? b.number)).map((h, i) => [h.number, i]));
  return [0, 1].flatMap(lap => holes.map((h, i) => ({ ...h, number: i + 1 + lap * 9, handicap: rank.get(h.number)! * 2 + 1 + lap })));
}
