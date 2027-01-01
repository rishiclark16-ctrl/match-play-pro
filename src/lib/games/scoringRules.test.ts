/**
 * docs/scoring-rules.md, rule by rule, through the app's one money calculation.
 * Every expected number is worked out in the comments. Each rule that changed in 3.10 is
 * also run without the `rules` stamp: a round from before must keep the money it had.
 */
import { describe, it, expect } from 'vitest';
import type { GameConfig, HoleInfo, Player, Press, Score } from '@/types/golf';
import type { PropBet } from '@/types/betting';
import { mkRound } from '@/test/roundFixtures';
import { buildPlayersWithScores } from '@/lib/buildPlayersWithScores';
import { computeRoundMoney, type RoundMoneyInput } from './roundMoney';
import { nextUnplayedHole, pressOffer } from './pairs';
import { stampRules } from './rules';

const par4s = (n: number): HoleInfo[] => Array.from({ length: n }, (_, i) => ({ number: i + 1, par: 4, handicap: i + 1 }));
const fours = (n: number, changes: Record<number, number> = {}) => Array.from({ length: n }, (_, i) => changes[i + 1] ?? 4);
const people = (...hcps: (number | undefined)[]): Player[] =>
  hcps.map((handicap, i) => ({ id: 'abcd'[i], roundId: 'r1', name: 'ABCD'[i], orderIndex: i, handicap }));
const card = (rows: Record<string, number[]>): Score[] => Object.entries(rows).flatMap(([playerId, strokes]) =>
  strokes.map((s, i) => ({ id: `${playerId}${i + 1}`, roundId: 'r1', playerId, holeNumber: i + 1, strokes: s })));
const game = (g: Partial<GameConfig> & Pick<GameConfig, 'type'>): GameConfig => ({ id: g.type, stakes: 5, useNet: false, rules: 2, ...g });
const house = (stakes: number, ...rules: [string, (string | number | boolean | null)?][]): GameConfig => game({
  type: 'house', stakes, useNet: undefined,
  activePrimitives: [...rules, ['settlement_unit_value', stakes] as [string, number]].map(([id, value = null]) => ({ id, value })),
});
const press = (startHole: number): Press => ({ id: `p${startHole}`, startHole, initiatedBy: 'b', stakes: 5, status: 'active' });

function money(games: GameConfig[], players: Player[], scores: Score[], extra: Omit<Partial<RoundMoneyInput>, 'round'> & { round?: object } = {}) {
  const holes = extra.round && 'holeInfo' in extra.round ? extra.round.holeInfo as HoleInfo[] : par4s(18);
  const { round, ...input } = extra;
  const m = computeRoundMoney({ round: mkRound(games, holes, round), players, scores, ...input });
  const totals = Object.fromEntries(m.totals);
  expect(Math.abs(Object.values(totals).reduce((a, b) => a + b, 0))).toBeLessThan(0.005);
  return totals;
}
/** The same game as a round set up before 3.10 stored it. */
const before = (g: GameConfig): GameConfig => { const { rules: _, ...rest } = g; return rest as GameConfig; };

describe('handicap strokes on nine holes', () => {
  it('a 10 handicap gets 5 strokes at a course rated 71.5, not 23', () => {
    const round = mkRound([], par4s(9), { rating: 71.5, slope: 113 });
    const got = buildPlayersWithScores(round, people(10, 20, 0), []).map(p => p.playingHandicap);
    // Half the index, and half of (71.5 - 72): 5 - 0.25 = 4.75, 10 - 0.25 = 9.75, -0.25.
    expect(got).toEqual([5, 10, 0]);
  });
  it('nine-hole and full ratings of the same course give the same strokes', () => {
    const at = (rating: number) => buildPlayersWithScores(mkRound([], par4s(9), { rating }), people(18), [])[0].playingHandicap;
    expect(at(70)).toBe(at(35));
  });
});

describe('rules 1 and 2: a Nassau is won on holes, pair by pair', () => {
  // A wins 1 and 2 by a stroke each; B wins 3 by four. Strokes: B leads the front by 2.
  const scores = card({ a: fours(18, { 1: 3, 2: 3, 3: 8 }), b: fours(18) });
  it('two players: holes won decide each bet', () => {
    // Front and overall to A, 2 holes to 1. Back halved. B pays 2 × $5.
    expect(money([game({ type: 'nassau' })], people(0, 0), scores)).toEqual({ a: 10, b: -10 });
  });
  it('total strokes is a switch', () => {
    expect(money([game({ type: 'nassau', nassauScoring: 'strokes' })], people(0, 0), scores)).toEqual({ a: -10, b: 10 });
  });
  it('a round from before 3.10 still settles on strokes', () => {
    expect(money([before(game({ type: 'nassau' }))], people(0, 0), scores)).toEqual({ a: -10, b: 10 });
  });
  it('four players: each pair settles its own three bets', () => {
    // A birdies 1 and 10: 1 up on each nine and 2 up overall against all three others.
    const all = card({ a: fours(18, { 1: 3, 10: 3 }), b: fours(18), c: fours(18), d: fours(18) });
    expect(money([game({ type: 'nassau' })], people(0, 0, 0, 0), all)).toEqual({ a: 45, b: -15, c: -15, d: -15 });
  });
  it('each pair uses the strokes between those two', () => {
    // A 0, B 9, C 18, everyone makes 4s. B gets 9 from A (holes 1-9): front and overall to B.
    // C gets 18 from A: all three to C. C gets 9 from B (1-9): front and overall to C.
    expect(money([game({ type: 'nassau', useNet: true })], people(0, 9, 18), card({ a: fours(18), b: fours(18), c: fours(18) })))
      .toEqual({ a: -25, b: 0, c: 25 });
  });
  it('nine holes is one bet', () => {
    const nine = { round: { holeInfo: par4s(9) } };
    expect(money([game({ type: 'nassau' })], people(0, 0), card({ a: fours(9, { 1: 3 }), b: fours(9) }), nine)).toEqual({ a: 5, b: -5 });
  });
});

describe('rule 3: presses', () => {
  const auto = game({ type: 'nassau', autoPress: true });
  it('start on the next hole, end with the nine, and can be pressed again', () => {
    // A wins 1-4. Two down after 2: press from 3. That press is two down after 4: press from 5.
    // 5-9 halved. Front A, press 3 A (2 up), press 5 halved. Back halved. Overall A: 3 × $5.
    const scores = card({ a: fours(18, { 1: 3, 2: 3, 3: 3, 4: 3 }), b: fours(18) });
    expect(money([auto], people(0, 0), scores)).toEqual({ a: 15, b: -15 });
  });
  it('a press does not run into the back nine', () => {
    // A wins 1, 2: press from 3, halved to 9. B wins 10: back to B. Front A, back B, overall A.
    const scores = card({ a: fours(18, { 1: 3, 2: 3 }), b: fours(18, { 10: 3 }) });
    expect(money([auto], people(0, 0), scores)).toEqual({ a: 5, b: -5 });
  });
  it('none starts on the last hole of a nine', () => {
    // A wins 7 and 8: two down after 8, but 9 is the last hole. Front and overall only.
    const scores = card({ a: fours(18, { 7: 3, 8: 3 }), b: fours(18) });
    expect(money([auto], people(0, 0), scores)).toEqual({ a: 10, b: -10 });
  });
  it('belongs to the pair that is down', () => {
    // A beats B and C on 1 and 2: each presses A from 3, halved. B v C halved throughout.
    const scores = card({ a: fours(18, { 1: 3, 2: 3, 5: 3 }), b: fours(18), c: fours(18) });
    // A v each: front, press (wins 5), overall = $15 from each.
    expect(money([auto], people(0, 0, 0), scores)).toEqual({ a: 30, b: -15, c: -15 });
  });
  it('a called press covers its own nine only', () => {
    // A wins 1 and 2; B presses from 3 and wins 4. Front A (2-1), press B, overall A.
    const scores = card({ a: fours(18, { 1: 3, 2: 3 }), b: fours(18, { 4: 3 }) });
    expect(money([game({ type: 'nassau' })], people(0, 0), scores, { presses: [press(3)] })).toEqual({ a: 5, b: -5 });
  });
  it('can only be called for a hole nobody has played', () => {
    const scores = card({ a: fours(5, { 1: 3, 2: 3 }), b: fours(5) });
    expect(nextUnplayedHole(scores, 2)).toBe(6);
    const ask = { game: game({ type: 'nassau' }), players: buildPlayersWithScores(mkRound([], par4s(18)), people(0, 0), scores), scores, holeInfo: par4s(18), presses: [] };
    expect(pressOffer({ ...ask, currentHole: 2 })).toEqual({ playerId: 'b', down: 2, startHole: 6 });
    expect(pressOffer({ ...ask, currentHole: 9 })).toBeNull();
    expect(pressOffer({ ...ask, currentHole: 5, game: auto })).toBeNull();
  });
});

describe('a singles match with three or more', () => {
  it('pays pair by pair instead of nothing', () => {
    // A beats B and C; B beats C.
    const scores = card({ a: fours(18, { 1: 2 }), b: fours(18, { 1: 3 }), c: fours(18) });
    expect(money([game({ type: 'match', stakes: 20 })], people(0, 0, 0), scores)).toEqual({ a: 40, b: 0, c: -40 });
  });
});

describe('rules 4, 5, 6 and 10: strokes belong to the game', () => {
  it('a match is off the low man; skins on the same card use full strokes', () => {
    // A 9, B 18, all 4s. Match: B gets 9 (holes 1-9) and wins. Skins: A gets one on 1-9,
    // B on all 18, so 1-9 tie and carry to 10: B wins 10 (worth 10) and 11-18. 18 skins.
    const scores = card({ a: fours(18), b: fours(18) });
    const m = computeRoundMoney({
      round: mkRound([game({ type: 'match', stakes: 20, useNet: true }), game({ type: 'skins', stakes: 1, useNet: true })], par4s(18), { matchPlay: true }),
      players: people(9, 18), scores,
    });
    expect(m.breakdown.get('b')).toMatchObject({ match: 20, skins: 18 });
    // Everyone's net is their own: 72 - 9 and 72 - 18, not 72 and 63.
    expect(m.players.map(p => p.totalNetStrokes)).toEqual([63, 54]);
  });
  it('a team match is off the low man', () => {
    // A 18, B 18, C 18, D 36, all 4s: off the low man only D gets strokes, one a hole.
    const teams = [['a', 'b'], ['c', 'd']].map((playerIds, i) => ({ id: `t${i}`, name: `T${i}`, playerIds, color: '#000' }));
    const scores = card({ a: fours(18), b: fours(18), c: fours(18), d: fours(18) });
    const m = computeRoundMoney({
      round: mkRound([game({ type: 'match', useNet: true, matchPlayFormat: 'fourball', matchPlayTeams: teams })], par4s(18)),
      players: people(18, 18, 18, 36), scores,
    });
    expect(m.results.matchResult!.holeResults[0].strokesReceived).toEqual({ a: 0, b: 0, c: 0, d: 1 });
  });
  it('90% applies to the unrounded course handicap', () => {
    // Index 9.4 at slope 120 = 9.98. 90% = 8.98 → 9 strokes. (90% of the index, 8.46, is 8.98 too;
    // rounding first, 10 × 0.9 = 9.) Index 10.5 at 113: 10.5 × 0.9 = 9.45 → 9, not 11 × 0.9 = 10.
    const scores = card({ a: fours(18), b: fours(18) });
    const m = computeRoundMoney({
      round: mkRound([game({ type: 'skins', stakes: 1, useNet: true, carryover: false, handicapPct: 90 })], par4s(18)),
      players: people(0, 10.5), scores,
    });
    expect(m.totals.get('b')).toBe(9);
  });
});

describe('rule 12: Wolf ties', () => {
  it('a tied hole doubles the next one only when that switch is on', async () => {
    const { withWolfResults } = await import('./wolfRound');
    const scores = card({ a: [4, 3], b: [4, 4], c: [4, 4], d: [4, 4] });
    const picks = [{ holeNumber: 1, wolfId: 'a', partnerId: 'b', isBlindWolf: false }, { holeNumber: 2, wolfId: 'b', partnerId: 'a', isBlindWolf: false }];
    const points = (g: GameConfig) => withWolfResults(mkRound([g], par4s(18)), people(0, 0, 0, 0), scores).games[0].wolfResults!.map(r => r.points);
    expect(points(game({ type: 'wolf', wolfPicks: picks }))).toEqual([0, 4]);
    expect(points(game({ type: 'wolf', wolfPicks: picks, carryover: true }))).toEqual([0, 8]);
    // Blind wolf (2 × 12 = 24 points) after a tie doubles to 48; before 3.10 it was 24 + 4.
    const blind = [picks[0], { holeNumber: 2, wolfId: 'a', partnerId: null, isBlindWolf: true }];
    expect(points(game({ type: 'wolf', wolfPicks: blind, carryover: true }))).toEqual([0, 48]);
    expect(points(before(game({ type: 'wolf', wolfPicks: blind, carryover: true })))).toEqual([0, 28]);
  });
});

describe('rule 13: birdies are gross', () => {
  it('a net birdie pays no bonus and does not flip a Vegas score', () => {
    // B gets a stroke on every hole and makes 4s: net birdies all day, no real ones.
    const two = card({ a: fours(18), b: fours(18) });
    const bonus = house(1, ['bonus_birdie_unit', 1]);
    expect(money([bonus], people(0, 18), two)).toEqual({ a: 0, b: 0 });
    expect(money([before(bonus)], people(0, 18), two)).toEqual({ a: -18, b: 18 });
    // Hole 1: A 4 and B 5, net 4 and 4 (B's stroke), against C 4 and D 6. 44 v 46: A & B +2.
    // D's stroke makes a net 5. No flips.
    const four = card({ a: [4], b: [5], c: [4], d: [7] });
    const vegas = game({ type: 'vegas', stakes: 1, useNet: true });
    expect(money([vegas], people(0, 18, 0, 18), four, { throughHole: 1 })).toEqual({ a: 2, b: 2, c: -2, d: -2 });
    // C's net 3 is not a birdie: 44 v 36 is 8 to C & D, without flipping 44.
    expect(money([vegas], people(0, 18, 18, 18), card({ a: [4], b: [6], c: [4], d: [7] }), { throughHole: 1 }))
      .toEqual({ a: -9, b: -9, c: 9, d: 9 });
    expect(money([{ ...vegas, netBirdies: true }], people(0, 18, 18, 18), card({ a: [4], b: [6], c: [4], d: [7] }), { throughHole: 1 }))
      .toEqual({ a: -18, b: -18, c: 18, d: 18 });
  });
});

describe('rule 14: Sixes is one bet for each six holes', () => {
  // A & B win 1 and 2 against C & D; everything else halved.
  const scores = card({ a: fours(18, { 1: 3, 2: 3 }), b: fours(18), c: fours(18), d: fours(18) });
  it('pays the stake once a six', () => {
    expect(money([game({ type: 'sixes' })], people(0, 0, 0, 0), scores)).toEqual({ a: 5, b: 5, c: -5, d: -5 });
  });
  it('per hole up is a switch, and how older rounds stay', () => {
    const perHole = { a: 10, b: 10, c: -10, d: -10 };
    expect(money([game({ type: 'sixes', sixesPayout: 'per_hole' })], people(0, 0, 0, 0), scores)).toEqual(perHole);
    expect(money([before(game({ type: 'sixes' }))], people(0, 0, 0, 0), scores)).toEqual(perHole);
  });
});

describe('rule 15: the last snake pays once', () => {
  const snake = (holeNumber: number, winnerId: string): PropBet => ({ id: `s${holeNumber}`, roundId: 'r1', type: 'snake', holeNumber, stakes: 3, winnerId, createdAt: new Date('2027-02-01') });
  const scores = card({ a: fours(18), b: fours(18), c: fours(18) });
  const propBets = [snake(3, 'a'), snake(12, 'b'), snake(9, 'c')];
  it('only the last holder pays', () => {
    expect(money([game({ type: 'skins' })], people(0, 0, 0), scores, { propBets })).toEqual({ a: 3, b: -6, c: 3 });
  });
  it('a round with no games goes by its date', () => {
    expect(money([], people(0, 0, 0), scores, { propBets, round: { createdAt: new Date('2027-02-01') } })).toEqual({ a: 3, b: -6, c: 3 });
    expect(money([], people(0, 0, 0), scores, { propBets, round: { createdAt: new Date('2026-09-23') } })).toEqual({ a: 0, b: 0, c: 0 });
  });
});

describe('rule 16: stopping early pays only what is settled', () => {
  it('a bet that can no longer be lost is paid; the rest are cancelled', () => {
    // Stopped after 12. A won 1-6 and 10: front closed out (6 up, all played), overall 7 up with
    // 6 left: won. Back 1 up with 6 left: cancelled.
    const scores = card({ a: fours(12, { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3, 10: 3 }), b: fours(12) });
    expect(money([game({ type: 'nassau' })], people(0, 0), scores)).toEqual({ a: 10, b: -10 });
    // B had four to play and is only three down overall: cancelled too.
    const close = card({ a: fours(14, { 1: 3, 2: 3, 3: 3 }), b: fours(14) });
    expect(money([game({ type: 'nassau' })], people(0, 0), close)).toEqual({ a: 5, b: -5 });
  });
  it('an unfinished six is cancelled unless it is already won', () => {
    // After 10: the first six to A & B. Second six A & C 1 up with 2 left: cancelled.
    const scores = card({ a: fours(10, { 1: 3, 7: 3 }), b: fours(10), c: fours(10), d: fours(10) });
    expect(money([game({ type: 'sixes' })], people(0, 0, 0, 0), scores)).toEqual({ a: 5, b: 5, c: -5, d: -5 });
  });
  it('live, the card still shows who is ahead', () => {
    const scores = card({ a: fours(1, { 1: 3 }), b: fours(1) });
    expect(money([game({ type: 'nassau' })], people(0, 0), scores, { throughHole: 1 })).toEqual({ a: 10, b: -10 });
  });
});

describe('house games pay like the normal games', () => {
  it('a Nassau with four pays every pair (it paid nothing)', () => {
    const scores = card({ a: fours(18, { 1: 3, 10: 3 }), b: fours(18), c: fours(18), d: fours(18) });
    const g = house(5, ['format_nassau']);
    expect(money([g], people(0, 0, 0, 0), scores)).toEqual({ a: 45, b: -15, c: -15, d: -15 });
    expect(money([before(g)], people(0, 0, 0, 0), scores)).toEqual({ a: 0, b: 0, c: 0, d: 0 });
  });
  it('presses pay, at the game stake', () => {
    // A wins 1, 2 and 5: press from 3 to A. Front, press, overall: 3 × $5.
    const scores = card({ a: fours(18, { 1: 3, 2: 3, 5: 3 }), b: fours(18) });
    expect(money([house(5, ['format_nassau'], ['press_auto_x_down', 2])], people(0, 0), scores)).toEqual({ a: 15, b: -15 });
    expect(money([house(5, ['format_nassau'])], people(0, 0), scores)).toEqual({ a: 10, b: -10 });
  });
  it('a birdie press starts on the next hole', () => {
    // B birdies 3: press from 4. A wins 5, 6. Front A 2-1, press A, overall A.
    const scores = card({ a: fours(18, { 5: 3, 6: 3 }), b: fours(18, { 3: 3 }) });
    // A's birdies on 5 and 6 also press, from 6 and 7: A wins the one from 6, 7 is halved.
    expect(money([house(5, ['format_nassau'], ['press_auto_birdie'])], people(0, 0), scores)).toEqual({ a: 20, b: -20 });
  });
  it('uses the strokes on the scorecard', () => {
    // Typed-in strokes: A gets 18, makes 5s against B's 4s. Every hole ties.
    const players = people(undefined, undefined).map((p, i) => ({ ...p, manualStrokes: i === 0 ? 18 : 0 }));
    const scores = card({ a: Array(18).fill(5), b: fours(18) });
    const extra = { round: { handicapMode: 'manual' } };
    expect(money([house(5, ['format_skins'])], players, scores, extra)).toEqual({ a: 0, b: 0 });
    expect(money([before(house(5, ['format_skins']))], players, scores, extra)).toEqual({ a: -90, b: 90 });
  });
  it('a Quota covers the holes played', () => {
    const g = house(1, ['format_quota']);
    // Nine holes: scratch makes 9 pars (18 of 18), an 18 makes 9 bogeys (9 of 9). Even.
    const nine = card({ a: fours(9), b: Array(9).fill(5) });
    expect(money([g], people(0, 18), nine, { round: { holeInfo: par4s(9) } })).toEqual({ a: 0, b: 0 });
    // Stopped after 12, and after one hole live: still even.
    const twelve = card({ a: fours(12), b: Array(12).fill(5) });
    expect(money([g], people(0, 18), twelve)).toEqual({ a: 0, b: 0 });
    expect(money([g], people(0, 18), twelve, { throughHole: 1 })).toEqual({ a: 0, b: 0 });
    // B birdies the last instead: 4 points instead of 1.
    expect(money([g], people(0, 18), card({ a: fours(18), b: [...Array(17).fill(5), 3] }))).toEqual({ a: -3, b: 3 });
  });
});

describe('the rules stamp', () => {
  it('is put on every game once', () => {
    expect(stampRules([before(game({ type: 'skins' })), game({ type: 'match' })]).map(g => g.rules)).toEqual([2, 2]);
  });
});
