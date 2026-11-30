import { describe, it, expect } from 'vitest';
import {
  applyWolfPick,
  calculateWolf,
  calculateWolfStandings,
  getWolfHoleContext,
  isValidWolfPick,
  resolveWolfResults,
  wolfForHole,
  wolfPickNeededHoles,
} from './wolf';
import { withWolfResults } from './wolfRound';
import type { GameConfig, HoleInfo, Player, Round, Score, WolfPick } from '@/types/golf';

// Recording the wolf's pick on the scorecard, and paying Wolf from the recorded picks.

const R = 'round-1';
const player = (id: string, name: string, orderIndex: number, handicap?: number): Player =>
  ({ id, name, roundId: R, orderIndex, handicap });
const holes = (n: number): HoleInfo[] => Array.from({ length: n }, (_, i) => ({ number: i + 1, par: 4, handicap: i + 1 }));

const A = player('a', 'Al Adams', 0);
const B = player('b', 'Bo Brown', 1);
const C = player('c', 'Cy Clark', 2);
const D = player('d', 'Di Dunn', 3);
const four = [A, B, C, D];
const three = [A, B, C];

/** Scores for a hole: everyone `base` except the overrides. */
function hole(players: Player[], number: number, overrides: Record<string, number> = {}, base = 4): Score[] {
  return players.map(p => ({ id: `${p.id}-${number}`, roundId: R, playerId: p.id, holeNumber: number, strokes: overrides[p.id] ?? base }));
}

const pick = (holeNumber: number, wolfId: string, partnerId: string | null, isBlindWolf = false): WolfPick =>
  ({ holeNumber, wolfId, partnerId, isBlindWolf });

const points = (players: Player[], picks: WolfPick[], scores: Score[], holeInfo: HoleInfo[], carryover = false) => {
  const { results } = resolveWolfResults({ picks, players, scores, holeInfo, carryover });
  return Object.fromEntries(calculateWolfStandings(results, players, 1).map(s => [s.playerId, s.totalPoints]));
};
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

describe('who is the wolf on hole N', () => {
  it('rotates by batting order, 4 players', () => {
    const order = Array.from({ length: 16 }, (_, i) => wolfForHole(four, i + 1, [], 18)?.id).join('');
    expect(order).toBe('abcdabcdabcdabcd');
  });

  it('rotates by batting order, 3 players, and through a 9-hole round', () => {
    expect(Array.from({ length: 9 }, (_, i) => wolfForHole(three, i + 1, [], 9)?.id).join('')).toBe('abcabcabc');
  });

  it('follows orderIndex, not array order', () => {
    expect(wolfForHole([D, C, B, A], 1, [], 18)?.id).toBe('a');
  });

  it('17 and 18: the player in last place on points is the wolf', () => {
    // b went lone wolf on 2 and lost: b -12, the rest +4.
    const results = resolveWolfResults({
      picks: [pick(2, 'b', null)], players: four, scores: hole(four, 2, { b: 5 }), holeInfo: holes(18), carryover: false,
    }).results;
    expect(wolfForHole(four, 17, results, 18)?.id).toBe('b');
    expect(wolfForHole(four, 18, results, 18)?.id).toBe('b');
    // On 16 it's still the rotation (d).
    expect(wolfForHole(four, 16, results, 18)?.id).toBe('d');
  });

  it('tied for last: the earliest seat among them', () => {
    // c and d lose a partnered hole (a + b win): a +2, b +2, c -2, d -2.
    const results = resolveWolfResults({
      picks: [pick(1, 'a', 'b')], players: four, scores: hole(four, 1, { a: 3 }), holeInfo: holes(18), carryover: false,
    }).results;
    expect(wolfForHole(four, 17, results, 18)?.id).toBe('c');
    // Nobody has a point: all tied, so seat 1.
    expect(wolfForHole(four, 17, [], 18)?.id).toBe('a');
  });

  it('only counts holes before this one (hole 18 sees hole 17)', () => {
    const scores = [...hole(four, 1, { a: 3 }), ...hole(four, 17, { c: 5 })];
    const results = resolveWolfResults({
      picks: [pick(1, 'a', 'b'), pick(17, 'c', null)], players: four, scores, holeInfo: holes(18), carryover: false,
    }).results;
    // After 1: c and d -2 → c is wolf on 17. c loses alone on 17 (-12) → still c on 18.
    expect(wolfForHole(four, 17, results, 18)?.id).toBe('c');
    expect(wolfForHole(four, 18, results, 18)?.id).toBe('c');
  });
});

describe('recording and changing a pick', () => {
  const games: GameConfig[] = [
    { id: 'skins', type: 'skins', stakes: 1 },
    { id: 'w', type: 'wolf', stakes: 2, carryover: false, wolfPicks: [] },
  ];

  it('records a pick on the wolf game only', () => {
    const next = applyWolfPick(games, 'w', pick(1, 'a', 'c'));
    expect(next[0]).toBe(games[0]);
    expect(next[1].wolfPicks).toEqual([pick(1, 'a', 'c')]);
    expect(games[1].wolfPicks).toEqual([]); // not mutated
  });

  it('changing a pick replaces that hole and keeps the others in hole order', () => {
    let next = applyWolfPick(games, 'w', pick(2, 'b', 'a'));
    next = applyWolfPick(next, 'w', pick(1, 'a', 'c'));
    next = applyWolfPick(next, 'w', pick(2, 'b', null, true));
    expect(next[1].wolfPicks).toEqual([pick(1, 'a', 'c'), pick(2, 'b', null, true)]);
  });

  it('starts the pick list on a game that has none', () => {
    const next = applyWolfPick([{ id: 'w', type: 'wolf', stakes: 1 }], 'w', pick(1, 'a', null));
    expect(next[0].wolfPicks).toEqual([pick(1, 'a', null)]);
  });

  it('blind always means alone', () => {
    const next = applyWolfPick(games, 'w', pick(1, 'a', 'b', true));
    expect(next[1].wolfPicks?.[0]).toEqual(pick(1, 'a', 'b', false));
    expect(isValidWolfPick(pick(1, 'a', 'b', true), four)).toBe(false);
    expect(isValidWolfPick(pick(1, 'a', 'a'), four)).toBe(false);
    expect(isValidWolfPick(pick(1, 'zz', null), four)).toBe(false);
    expect(isValidWolfPick(pick(1, 'a', null, true), four)).toBe(true);
  });

  it('a changed pick re-scores the hole', () => {
    const scores = hole(four, 1, { a: 3 });
    expect(points(four, [pick(1, 'a', 'b')], scores, holes(18))).toMatchObject({ a: 2, b: 2, c: -2, d: -2 });
    expect(points(four, [pick(1, 'a', null)], scores, holes(18))).toMatchObject({ a: 12, b: -4, c: -4, d: -4 });
  });

  it('the hole context reads the recorded pick', () => {
    const ctx = getWolfHoleContext(four, 1, [], 1, false, { picks: [pick(1, 'a', 'c')], totalHoles: 18 });
    expect(ctx).toMatchObject({ wolfId: 'a', partnerId: 'c', partnerName: 'Cy', decisionMade: true, message: 'Partnered with Cy' });
    const none = getWolfHoleContext(four, 2, [], 1, false, { picks: [pick(1, 'a', 'c')], totalHoles: 18 });
    expect(none).toMatchObject({ wolfId: 'b', decisionMade: false });
  });
});

describe('a scored hole with no pick', () => {
  it('is "pick needed" and left out of the money', () => {
    const scores = [...hole(four, 1, { a: 3 }), ...hole(four, 2, { b: 3 })];
    const r = resolveWolfResults({ picks: [pick(1, 'a', 'b')], players: four, scores, holeInfo: holes(18), carryover: false });
    expect(r.pickNeeded).toEqual([2]);
    expect(r.results.map(x => x.holeNumber)).toEqual([1]);
    expect(points(four, [pick(1, 'a', 'b')], scores, holes(18))).toMatchObject({ a: 2, b: 2, c: -2, d: -2 });
    expect(wolfPickNeededHoles({ wolfPicks: [pick(1, 'a', 'b')] }, four, scores, holes(18))).toEqual([2]);
  });

  it('a hole still being scored is not "pick needed"', () => {
    const scores = hole(four, 1).filter(s => s.playerId !== 'd');
    expect(resolveWolfResults({ picks: [], players: four, scores, holeInfo: holes(18), carryover: false }).pickNeeded).toEqual([]);
  });

  it('an invalid pick (player not in the round) counts as no pick', () => {
    const r = resolveWolfResults({ picks: [pick(1, 'zz', null)], players: four, scores: hole(four, 1), holeInfo: holes(18), carryover: false });
    expect(r.pickNeeded).toEqual([1]);
    expect(r.results).toEqual([]);
  });

  it('a carry waits over a pick-needed hole for the next counted hole', () => {
    const scores = [...hole(four, 1), ...hole(four, 2, { c: 3 }), ...hole(four, 3, { c: 3 })];
    const picks = [pick(1, 'a', 'b'), pick(3, 'c', 'd')];
    const r = resolveWolfResults({ picks, players: four, scores, holeInfo: holes(18), carryover: true });
    expect(r.pickNeeded).toEqual([2]);
    expect(r.results.find(x => x.holeNumber === 3)?.points).toBe(8); // 4 + 4 carried from the push on 1
  });
});

describe('money from recorded picks', () => {
  /**
   * The scorekeeper's view: on each hole the wolf is whoever the app shows (rotation,
   * last place on 17-18), and the pick is made for that wolf.
   */
  function playRound(players: Player[], totalHoles: number, plan: (wolf: string, hole: number) => WolfPick | null, scores: Score[], carryover: boolean) {
    let picks: WolfPick[] = [];
    const wolves: string[] = [];
    for (let h = 1; h <= totalHoles; h++) {
      const { results } = resolveWolfResults({ picks, players, scores, holeInfo: holes(totalHoles), carryover });
      const wolf = wolfForHole(players, h, results, totalHoles)!.id;
      wolves.push(wolf);
      const p = plan(wolf, h);
      if (p) picks = [...picks.filter(x => x.holeNumber !== h), p];
    }
    return { picks, wolves };
  }

  it('a full 4-player round, $2 a point (hand-checked)', () => {
    // Par 4 everywhere; everyone makes 4 unless listed.
    const scores = [
      ...hole(four, 1, { a: 3 }),  // a + b beat c, d: 4 pts → a +2, b +2, c -2, d -2
      ...hole(four, 2, { b: 5 }),  // b alone loses: 12 → b -12, others +4
      ...hole(four, 3, { c: 3 }),  // c blind alone wins: 24 → c +24, others -8
      ...hole(four, 4, { b: 3 }),  // d + a lose to b, c: d -2, a -2, b +2, c +2
      ...Array.from({ length: 12 }, (_, i) => hole(four, i + 5)).flat(), // 5-16 pushed
      ...hole(four, 17, { b: 3 }), // last place (b) is wolf, alone, wins: b +12, others -4
      ...hole(four, 18, { a: 3 }), // last place (d) is wolf with c, loses to a, b: d -2, c -2, a +2, b +2
    ];
    const seatAfter = (id: string) => four[(four.findIndex(p => p.id === id) + 1) % 4].id;
    const { picks, wolves } = playRound(four, 18, (wolf, h) => {
      if (h === 2 || h === 17) return pick(h, wolf, null);
      if (h === 3) return pick(h, wolf, null, true);
      if (h === 4) return pick(h, wolf, 'a');
      if (h === 18) return pick(h, wolf, 'c');
      return pick(h, wolf, seatAfter(wolf));
    }, scores, false);

    expect(wolves.join('')).toBe('abcdabcdabcdabcd' + 'bd');

    const round = {
      id: R, holes: 18, holeInfo: holes(18),
      games: [{ id: 'w', type: 'wolf', stakes: 2, carryover: false, wolfPicks: picks }],
    } as unknown as Round;
    const game = withWolfResults(round, four, scores).games[0];
    expect(game.wolfResults).toHaveLength(18);

    // The money contract: calculateWolfStandings(game.wolfResults, players, stakes).
    const standings = calculateWolfStandings(game.wolfResults!, four, game.stakes);
    const pts = Object.fromEntries(standings.map(s => [s.playerId, s.totalPoints]));
    const money = Object.fromEntries(standings.map(s => [s.playerId, s.earnings]));
    expect(pts).toEqual({ a: -6, b: -2, c: 22, d: -14 });
    expect(money).toEqual({ a: -12, b: -4, c: 44, d: -28 });
    expect(sum(money)).toBe(0);
    expect(standings.find(s => s.playerId === 'c')).toMatchObject({ loneWolfWins: 1, blindWolfWins: 1, timesAsWolf: 4 });
    expect(standings.find(s => s.playerId === 'b')?.timesAsWolf).toBe(5);
  });

  it('a 3-player round with carryovers and a pick-needed hole, $1 a point (hand-checked)', () => {
    const scores = [
      ...hole(three, 1),            // a + b vs c: push → 4 carry
      ...hole(three, 2, { b: 3 }),  // b alone wins 8 + 4 carried = 12 → b +12, a -6, c -6
      ...hole(three, 3, { b: 3 }),  // c + a lose to b: 4 → c -2, a -2, b +4 (lone hunter takes both shares)
      ...hole(three, 4, { a: 5 }),  // a blind alone loses 16 → a -16, b +8, c +8
      ...hole(three, 5, { c: 3 }),  // no pick recorded: left out
      ...hole(three, 6),            // c alone: push → 4 carry
      ...hole(three, 7).filter(s => s.playerId !== 'b'), // still being scored
      ...hole(three, 8, { a: 3 }),  // b + a beat c: 4 + 4 carried = 8 → b +4, a +4, c -8
    ];
    const plan: Record<number, WolfPick | null> = {
      1: pick(1, 'a', 'b'), 2: pick(2, 'b', null), 3: pick(3, 'c', 'a'), 4: pick(4, 'a', null, true),
      5: null, 6: pick(6, 'c', null), 7: pick(7, 'a', 'c'), 8: pick(8, 'b', 'a'), 9: null,
    };
    const { picks, wolves } = playRound(three, 9, (_w, h) => plan[h], scores, true);
    expect(wolves.join('')).toBe('abcabcabc');

    const r = resolveWolfResults({ picks, players: three, scores, holeInfo: holes(9), carryover: true });
    expect(r.pickNeeded).toEqual([5]);
    expect(r.results.map(x => x.holeNumber)).toEqual([1, 2, 3, 4, 6, 8]);
    expect(r.results.map(x => x.points)).toEqual([0, 12, 4, 16, 0, 8]);

    const before = points(three, picks, scores, holes(9), true);
    expect(before).toEqual({ a: -20, b: 28, c: -8 });
    expect(sum(before)).toBe(0);
    expect(calculateWolf(scores, three, r.results, 1, true, 9).carryover).toBe(0); // the carry was won on 8

    // The scorekeeper records hole 5 afterwards (b + c, c made 3): it now counts.
    const after = points(three, [...picks, pick(5, 'b', 'c')], scores, holes(9), true);
    expect(after).toEqual({ a: -24, b: 30, c: -6 });
    expect(sum(after)).toBe(0);
  });

  it('net games score the picks with handicap strokes', () => {
    // d gets a shot on every hole (18 handicap): a net 3 for d's gross 4 beats a's 3? ties it.
    const players = [player('a', 'Al', 0, 0), player('b', 'Bo', 1, 0), player('c', 'Cy', 2, 0), player('d', 'Di', 3, 18)];
    const scores = hole(players, 1, { a: 3 });
    const round = {
      id: R, holes: 18, holeInfo: holes(18), slope: 113, handicapMode: 'auto',
      games: [{ id: 'w', type: 'wolf', stakes: 1, carryover: false, useNet: true, wolfPicks: [pick(1, 'a', null)] }],
    } as unknown as Round;
    expect(withWolfResults(round, players, scores).games[0].wolfResults?.[0].winningTeam).toBe('push');
    const gross = { ...round, games: [{ ...round.games[0], useNet: false }] } as Round;
    expect(withWolfResults(gross, players, scores).games[0].wolfResults?.[0].winningTeam).toBe('wolf');
  });

  it('a blind wolf pays the game\'s blind multiplier', () => {
    const r = resolveWolfResults({
      picks: [pick(1, 'a', null, true)], players: four, scores: hole(four, 1, { a: 3 }), holeInfo: holes(18), carryover: false, blindMultiplier: 3,
    });
    expect(r.results[0].points).toBe(36); // 4 × 3 per hunter × 3 hunters
  });
});

describe('withWolfResults', () => {
  it('leaves a round without Wolf alone', () => {
    const round = { id: R, holes: 18, holeInfo: holes(18), games: [{ id: 's', type: 'skins', stakes: 1 }] } as unknown as Round;
    expect(withWolfResults(round, four, [])).toBe(round);
    expect(withWolfResults(null, four, [])).toBeNull();
  });

  it('keeps stored results on an old game that never recorded picks', () => {
    const stored = [{ holeNumber: 1, wolfId: 'a', partnerId: null, isBlindWolf: false, winningTeam: 'wolf' as const, points: 12 }];
    const round = { id: R, holes: 18, holeInfo: holes(18), games: [{ id: 'w', type: 'wolf', stakes: 1, wolfResults: stored }] } as unknown as Round;
    expect(withWolfResults(round, four, [])).toBe(round);
  });

  it('ignores stale stored results once picks exist', () => {
    const stale = [{ holeNumber: 1, wolfId: 'a', partnerId: null, isBlindWolf: false, winningTeam: 'wolf' as const, points: 12 }];
    const round = {
      id: R, holes: 18, holeInfo: holes(18),
      games: [{ id: 'w', type: 'wolf', stakes: 1, wolfPicks: [pick(1, 'a', 'b')], wolfResults: stale }],
    } as unknown as Round;
    const res = withWolfResults(round, four, hole(four, 1, { c: 3 })).games[0].wolfResults;
    expect(res).toEqual([{ holeNumber: 1, wolfId: 'a', partnerId: 'b', isBlindWolf: false, winningTeam: 'hunters', points: 4 }]);
  });
});
