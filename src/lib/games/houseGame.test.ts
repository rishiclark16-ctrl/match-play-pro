/**
 * House game: back-nine skins and doubled holes (par 5s, the last hole).
 * Every expected number below is worked out by hand from the rules in the comments.
 */
import { describe, it, expect } from 'vitest';
import { calculateHouseGame } from './houseGame';
import { buildScoringConfig } from '@/lib/houseGame/engine';
import { buildConfig } from '@/engine/HouseGameEngine';
import type { HoleInfo, Player, Score } from '@/types/golf';
import type { HouseGameScoringConfig } from '@/types/houseGame';

const player = (id: string, orderIndex: number): Player => ({ id, name: id, orderIndex } as Player);
const A = player('A', 0);
const B = player('B', 1);
const C = player('C', 2);
const D = player('D', 3);

/** Par 4 everywhere except the par 5s listed. */
function course(holes: number, par5s: number[] = []): HoleInfo[] {
  return Array.from({ length: holes }, (_, i): HoleInfo => ({
    number: i + 1, par: par5s.includes(i + 1) ? 5 : 4, handicap: i + 1,
  }));
}

/** scores({ 5: { A: 4, B: 5 } }) → Score rows. */
function scores(byHole: Record<number, Record<string, number>>): Score[] {
  return Object.entries(byHole).flatMap(([hole, row]) =>
    Object.entries(row).map(([playerId, strokes]) => ({ id: `${playerId}-${hole}`, playerId, holeNumber: Number(hole), strokes } as Score)));
}

function config(ids: string[], patch: Partial<HouseGameScoringConfig> = {}): HouseGameScoringConfig {
  return { ...buildScoringConfig(ids.map(id => ({ id, value: null }))), ...patch };
}

function money(r: ReturnType<typeof calculateHouseGame>): Record<string, number> {
  return Object.fromEntries(r.standings.map(s => [s.playerId, s.netEarnings]));
}

const sum = (m: Record<string, number>) => Math.round(Object.values(m).reduce((a, b) => a + b, 0) * 100) / 100;

describe('house game: back-nine skins', () => {
  it('plays holes 10-18 and ignores the front nine (used to pay $0)', () => {
    // $2 skins, three players. Front: A wins hole 2 (not a skin: back nine only).
    // Back: B wins 10 (1 skin), 11 ties (carries), C wins 12 (2 skins), 13-18 tie
    // (the carry is never won, so refunded). Each skin: the other two pay $2 each.
    // B: +4 (hole 10) - 2×2 (C's two skins) = 0. C: +8 - 2 = +6. A: -2 - 4 = -6.
    const card: Record<number, Record<string, number>> = {};
    for (let h = 1; h <= 18; h++) card[h] = { A: 4, B: 4, C: 4 };
    card[2] = { A: 3, B: 4, C: 4 };
    card[10] = { A: 4, B: 3, C: 4 };
    card[12] = { A: 4, B: 4, C: 3 };
    const r = calculateHouseGame(scores(card), [A, B, C], course(18), config(['format_skins_back9_only'], { unitValue: 2 }), 113, 18);
    expect(money(r)).toEqual({ A: -6, B: 0, C: 6 });
    expect(r.skinsResult!.results.every(x => x.holeNumber >= 10)).toBe(true);
    expect(r.skinsResult!.results.filter(x => x.winnerId).map(x => [x.holeNumber, x.winnerId, x.value]))
      .toEqual([[10, 'B', 1], [12, 'C', 2]]);
  });

  it('a 9-hole round plays skins on all nine holes', () => {
    // A wins hole 2: B and C pay $1 each.
    const r = calculateHouseGame(scores({ 2: { A: 3, B: 4, C: 4 } }), [A, B, C], course(9), config(['format_skins_back9_only']), 113, 9);
    expect(money(r)).toEqual({ A: 2, B: -1, C: -1 });
  });
});

describe('house game: doubled holes', () => {
  it('par 5s double: a skin won on a par 5 pays double', () => {
    // $1 skins. Hole 5 is a par 5: A wins, worth 2 skins, B and C pay $2 each.
    // Hole 7 (par 4): B wins, A and C pay $1 each.
    // A: +4 - 1 = +3. B: +2 - 2 = 0. C: -2 - 1 = -3. (Before: A +1, B +1, C -2.)
    const card = scores({ 5: { A: 4, B: 5, C: 5 }, 7: { A: 4, B: 3, C: 4 } });
    const r = calculateHouseGame(card, [A, B, C], course(18, [5]), config(['format_skins', 'bonus_par5_double']), 113, 18);
    expect(money(r)).toEqual({ A: 3, B: 0, C: -3 });
    expect(r.holeResults.find(h => h.holeNumber === 5)!.activeBonuses).toContain('bonus_par5_double');
  });

  it('last hole doubles: skins carried onto 18, and a birdie bonus, all pay double', () => {
    // $1 skins + $1 birdie bonus. 17 ties (1 skin carries). C birdies 18: wins 2 skins,
    // doubled = 4 skins, so A and B pay $4 each (C +8). Birdie bonus doubled: A and B pay
    // $2 each (C +4). C +12, A -6, B -6. (Before: skins undoubled, only the birdie bonus
    // was doubled: C +8.)
    const card = scores({ 17: { A: 4, B: 4, C: 4 }, 18: { A: 4, B: 4, C: 3 } });
    const r = calculateHouseGame(card, [A, B, C], course(18), config(['format_skins', 'bonus_last_hole_double'], { birdieUnitBonus: 1 }), 113, 18);
    expect(money(r)).toEqual({ A: -6, B: -6, C: 12 });
    expect(r.holeResults.find(h => h.holeNumber === 18)!.activeBonuses).toContain('bonus_last_hole_double');
  });

  it('last hole doubles a greenie on a par-3 18th', () => {
    // $1 greenie on 18 (par 3): A has the only par. Doubled: B and C pay $2 each.
    const holes = course(18).map(h => (h.number === 18 ? { ...h, par: 3 } : h));
    const r = calculateHouseGame(scores({ 18: { A: 3, B: 4, C: 4 } }), [A, B, C], holes, config(['bonus_greenie', 'bonus_last_hole_double']), 113, 18);
    expect(money(r)).toEqual({ A: 4, B: -2, C: -2 });
  });

  it('a par-5 last hole with both rules counts 4×, and the last hole of a 9-hole round is 9', () => {
    // Stableford, $1 a point, heads-up. Hole 1 (par 4): A par 2 pts, B bogey 1 pt: 1 point.
    // Hole 9 (par 5, last hole): A birdie 3, B par 2: 1 point × 2 × 2 = 4.
    // A +5, B -5. (Before: +2.)
    const card = scores({ 1: { A: 4, B: 5 }, 9: { A: 4, B: 5 } });
    const r = calculateHouseGame(card, [A, B], course(9, [9]), config(['format_stableford', 'bonus_par5_double', 'bonus_last_hole_double']), 113, 9);
    expect(money(r)).toEqual({ A: 5, B: -5 });
  });

  it('Nines points on a par 5 count double', () => {
    // Hole 5 (par 5): A 4, B 5, C 6 → 5/3/1 points, doubled 10/6/2. $1 a point, pairwise:
    // A (10-6)+(10-2) = +12, B (6-10)+(6-2) = 0, C (2-10)+(2-6) = -12.
    const r = calculateHouseGame(scores({ 5: { A: 4, B: 5, C: 6 } }), [A, B, C], course(18, [5]), config(['format_nines', 'bonus_par5_double']), 113, 18);
    expect(money(r)).toEqual({ A: 12, B: 0, C: -12 });
  });

  it('Vegas points on the last hole count double', () => {
    // Seats A+B vs C+D. 18: A/B 4,4 = 44; C/D 4,5 = 45. A/B win 1 point, doubled = 2.
    // $1 a point, per man: A and B +2, C and D -2.
    const card = scores({ 18: { A: 4, B: 4, C: 4, D: 5 } });
    const r = calculateHouseGame(card, [A, B, C, D], course(18), config(['format_vegas', 'bonus_last_hole_double']), 113, 18);
    expect(money(r)).toEqual({ A: 2, B: 2, C: -2, D: -2 });
  });

  it('Bingo Bango Bongo points on a par 5 count double', () => {
    // Hole 5 (par 5): A wins all three. Each: B and C pay $1, doubled $2. A +12, B -6, C -6.
    const cfg = config(['format_bingo_bango_bongo', 'bonus_par5_double']);
    expect(cfg.bingoBangoBongo).toBe(true);
    const r = calculateHouseGame(
      scores({ 5: { A: 5, B: 5, C: 5 } }), [A, B, C], course(18, [5]), cfg, 113, 18,
      [{ holeNumber: 5, bingoPlayerId: 'A', bangoPlayerId: 'A', bongoPlayerId: 'A' }],
    );
    expect(money(r)).toEqual({ A: 12, B: -6, C: -6 });
  });

  it('without the rules nothing changes, and every result sums to zero', () => {
    const card = scores({ 5: { A: 4, B: 5, C: 6 }, 18: { A: 3, B: 4, C: 4 } });
    const plain = calculateHouseGame(card, [A, B, C], course(18, [5]), config(['format_skins', 'format_nines'], { birdieUnitBonus: 1 }), 113, 18);
    // Skins: A wins 5 and 18 (+2 each). Birdie bonus: A birdies both (4 on the par 5,
    // 3 on 18), +2 each. Nines on 5 and 18 (B and C tie on 18: 3+1 split, 2 each):
    // A 5+5, B 3+2, C 1+2 → A (10-5)+(10-3) = +12, B (5-10)+(5-3) = -3, C -9.
    expect(money(plain)).toEqual({ A: 4 + 4 + 12, B: -2 - 2 - 3, C: -2 - 2 - 9 });
    const doubled = calculateHouseGame(card, [A, B, C], course(18, [5]), config(['format_skins', 'format_nines', 'bonus_par5_double', 'bonus_last_hole_double'], { birdieUnitBonus: 1 }), 113, 18);
    expect(sum(money(plain))).toBe(0);
    expect(sum(money(doubled))).toBe(0);
    // Both doubled holes: everything doubles.
    expect(money(doubled)).toEqual({ A: 40, B: -14, C: -26 });
  });
});

describe('house game engine: doubled-hole warnings', () => {
  it('no longer says the last hole double is not applied', () => {
    expect(buildConfig([{ id: 'bonus_last_hole_double', value: null }]).warnings.join(' ')).not.toMatch(/not yet applied/);
  });

  it('says match-style bets are not doubled', () => {
    const { warnings } = buildConfig([{ id: 'format_nassau', value: null }, { id: 'bonus_par5_double', value: null }]);
    expect(warnings).toContain('Doubled holes apply to per-hole bets; Nassau is not doubled.');
  });
});

describe('house game: skins with carryovers', () => {
  it('a tied skin carries over at full value, as the rule describes', () => {
    // $5 skins, two players: tie hole 1, A wins hole 2, tie the rest. A wins both skins.
    const scores = Array.from({ length: 18 }, (_, i) => i + 1).flatMap(holeNumber => [
      { id: `a${holeNumber}`, roundId: 'r', playerId: 'A', holeNumber, strokes: holeNumber === 2 ? 3 : 4 },
      { id: `b${holeNumber}`, roundId: 'r', playerId: 'B', holeNumber, strokes: 4 },
    ]) as Parameters<typeof calculateHouseGame>[0];
    const r = calculateHouseGame(scores, [A, B], course(18), config(['format_skins', 'carryover_skins_halved'], { unitValue: 5 }), 113, 18);
    expect(r.skinsResult!.standings.map(s => s.earnings)).toEqual([10, -10]);
  });
});
