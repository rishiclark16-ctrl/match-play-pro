import { describe, it, expect } from 'vitest';
import type { DbPlayer, DbScore } from '@/lib/transformers';
import { computeRoundMoney } from '@/lib/games/roundMoney';
import { transformPlayer, transformRound, transformScore } from '@/lib/transformers';
import {
  buildWatchRound, buildWatchRoundSummary, canScoreRound, initialsOf, shortNames,
  type DbPropBet, type DbWatchRound, type WatchRoundRows,
} from './watchRound';

const HOST = 'user-host';
const holeInfo = (n: number) => Array.from({ length: n }, (_, i) => ({ number: i + 1, par: i % 3 === 0 ? 3 : 4, handicap: i + 1 }));

function dbRound(extra: Partial<DbWatchRound> = {}): DbWatchRound {
  return {
    id: 'r1',
    course_name: 'Sonoma Gc',
    holes: 18,
    status: 'active',
    games: [],
    hole_info: holeInfo(18),
    join_code: 'ABCD',
    created_at: '2026-12-09T15:00:00Z',
    created_by: HOST,
    scorekeeper_ids: [],
    ...extra,
  };
}

function dbPlayer(id: string, name: string, order: number, extra: Partial<DbPlayer> = {}): DbPlayer {
  return { id, round_id: 'r1', name, order_index: order, ...extra };
}

/** Gross scores per player, hole 1 first. */
function dbScores(rows: Record<string, number[]>): DbScore[] {
  return Object.entries(rows).flatMap(([pid, strokes]) =>
    strokes.map((s, i) => ({ id: `${pid}-${i + 1}`, round_id: 'r1', player_id: pid, hole_number: i + 1, strokes: s })));
}

function rows(extra: Partial<WatchRoundRows> = {}): WatchRoundRows {
  return {
    round: dbRound(),
    players: [dbPlayer('a', 'Sam Carter', 0, { profile_id: HOST }), dbPlayer('b', 'Jack Torres', 1)],
    scores: [],
    presses: [],
    propBets: [],
    ...extra,
  };
}

describe('buildWatchRound', () => {
  it('opens on the first hole someone still needs a score on', () => {
    const w = buildWatchRound(rows({ scores: dbScores({ a: [4, 4, 4], b: [4, 4] }) }), HOST);
    expect(w.currentHole).toBe(3);
    expect(w.holes).toHaveLength(18);
    expect(w.holes[0]).toEqual({ number: 1, par: 3, handicap: 1, yardage: undefined });
    expect(w.scores).toContainEqual({ playerId: 'a', hole: 3, strokes: 4 });
  });

  it('marks the viewer and gives short names', () => {
    const w = buildWatchRound(rows(), HOST);
    expect(w.players.map(p => [p.shortName, p.initials, p.isYou])).toEqual([['Sam', 'SC', true], ['Jack', 'JT', false]]);
  });

  it('lets only the creator and named scorekeepers score, and nobody once finished', () => {
    expect(buildWatchRound(rows(), HOST).canScore).toBe(true);
    expect(buildWatchRound(rows(), 'someone-else').canScore).toBe(false);
    expect(buildWatchRound(rows({ round: dbRound({ scorekeeper_ids: ['k'] }) }), 'k').canScore).toBe(true);
    expect(buildWatchRound(rows({ round: dbRound({ status: 'complete' }) }), HOST).canScore).toBe(false);
  });

  it('pays a $10 match to the player up, live and final, summing to zero', () => {
    const match = { id: 'm', type: 'match', stakes: 10, useNet: false };
    // Sam wins hole 1, the rest are halved.
    const live = buildWatchRound(rows({ round: dbRound({ games: [match] }), scores: dbScores({ a: [3, 4, 4], b: [4, 4, 4] }) }), HOST);
    expect(live.money.hasMoney).toBe(true);
    expect(live.money.throughHole).toBe(4); // through the hole being played, like the phone
    expect(live.money.totals).toEqual([
      { playerId: 'a', amount: 10, display: '+$10' },
      { playerId: 'b', amount: -10, display: '−$10' },
    ]);
    expect(live.money.games).toEqual([{ key: 'match', label: 'Match', amounts: live.money.totals }]);
    expect(live.money.settlements).toEqual([{ from: 'b', to: 'a', amount: 10, display: '$10' }]);

    const a = [3, ...Array(17).fill(4)];
    const b = Array(18).fill(4);
    const done = buildWatchRound(rows({ round: dbRound({ games: [match], status: 'complete' }), scores: dbScores({ a, b }) }), HOST);
    expect(done.money.final).toBe(true);
    expect(done.money.totals.map(t => t.amount)).toEqual([10, -10]);
  });

  it('agrees with computeRoundMoney for a net skins + Nassau foursome', () => {
    const games = [
      { id: 's', type: 'skins', stakes: 2, carryover: true, useNet: true },
      { id: 'n', type: 'nassau', stakes: 5, useNet: true },
    ];
    const players = [
      dbPlayer('a', 'Sam Carter', 0, { profile_id: HOST, handicap: 4 }),
      dbPlayer('b', 'Jack Torres', 1, { handicap: 12 }),
      dbPlayer('c', 'Jack Lee', 2, { handicap: 18 }),
      dbPlayer('d', 'Mo', 3, { handicap: 0 }),
    ];
    const scores = dbScores({
      a: [4, 5, 3, 4, 4, 5, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 4, 5],
      b: [5, 5, 4, 4, 5, 4, 4, 4, 5, 4, 5, 4, 4, 5, 5, 4, 4, 4],
      c: [5, 6, 4, 5, 5, 5, 6, 4, 5, 5, 5, 6, 4, 5, 6, 5, 5, 5],
      d: [4, 4, 4, 4, 4, 4, 4, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
    });
    const r = dbRound({ games, status: 'complete' });
    const w = buildWatchRound(rows({ round: r, players, scores }), HOST);

    const direct = computeRoundMoney({
      round: { ...transformRound(r), createdBy: HOST },
      players: players.map(transformPlayer),
      scores: scores.map(transformScore),
    });
    for (const t of w.money.totals) expect(t.amount).toBeCloseTo(direct.totals.get(t.playerId) ?? 0, 2);
    expect(w.money.totals.reduce((s, t) => s + t.amount, 0)).toBeCloseTo(0, 2);
    expect(w.players.map(p => p.shortName)).toEqual(['Sam', 'Jack T.', 'Jack L.', 'Mo']);
    // Jack Lee (18) gets a stroke on every hole; Mo (scratch) on none.
    expect(Object.keys(w.players[2].strokes)).toHaveLength(18);
    expect(w.players[3].strokes).toEqual({});
  });

  it('has no money page for a round with no bets', () => {
    const w = buildWatchRound(rows({ scores: dbScores({ a: [4], b: [5] }) }), HOST);
    expect(w.money.hasMoney).toBe(false);
    expect(w.money.games).toEqual([]);
    expect(w.money.totals.every(t => t.amount === 0 && t.display === '$0')).toBe(true);
  });

  it('counts side bets as money', () => {
    const bet: DbPropBet = { id: 'g', round_id: 'r1', type: 'greenie', hole_number: 1, stakes: 2, winner_id: 'b', created_at: null };
    const w = buildWatchRound(rows({ scores: dbScores({ a: [3], b: [3] }), propBets: [bet] }), HOST);
    expect(w.money.hasMoney).toBe(true);
    expect(w.money.totals.find(t => t.playerId === 'b')?.amount).toBe(2);
  });

  it('falls back to par-4 holes for very old rounds with no hole info', () => {
    const w = buildWatchRound(rows({ round: dbRound({ hole_info: [], holes: 9 }) }), HOST);
    expect(w.holes.map(h => h.par)).toEqual(Array(9).fill(4));
  });
});

describe('buildWatchRoundSummary', () => {
  const players = [dbPlayer('a', 'Sam Carter', 0), dbPlayer('b', 'Jack Torres', 1), dbPlayer('g', 'Ghost', 2, { is_ghost: true })];

  it('reports thru and the hole to play, ignoring the ghost', () => {
    const s = buildWatchRoundSummary(dbRound(), players, dbScores({ a: [4, 4, 4], b: [4, 4] }), HOST);
    expect(s).toMatchObject({ currentHole: 3, thru: 2, holeCount: 18, canScore: true, playerNames: ['Sam', 'Jack'] });
  });

  it('is thru 18 when every hole is in', () => {
    const s = buildWatchRoundSummary(dbRound(), players, dbScores({ a: Array(18).fill(4), b: Array(18).fill(4) }), 'x');
    expect(s.thru).toBe(18);
    expect(s.canScore).toBe(false);
  });

  it('is thru 0 before anyone scores', () => {
    expect(buildWatchRoundSummary(dbRound(), players, [], HOST).thru).toBe(0);
  });
});

describe('helpers', () => {
  it('canScoreRound needs a viewer', () => {
    expect(canScoreRound({ created_by: '', scorekeeper_ids: [] }, '')).toBe(false);
  });
  it('shortNames only adds an initial on a clash', () => {
    expect(shortNames(['Jack Torres', 'Jack Lee', 'Jack'])).toEqual(['Jack T.', 'Jack L.', 'Jack']);
  });
  it('initials', () => {
    expect(initialsOf('Mo')).toBe('MO');
    expect(initialsOf('Mary Jo Smith')).toBe('MS');
    expect(initialsOf('  ')).toBe('?');
  });
});

describe('engine.bundle.js (what the watch-api edge function runs)', () => {
  it('gives the same payload as the source', async () => {
    // @ts-expect-error generated JS bundle, no types
    const bundle = await import('../../../supabase/functions/watch-api/engine.bundle.js');
    const input = rows({
      round: dbRound({ games: [{ id: 's', type: 'skins', stakes: 5, carryover: true, useNet: false }] }),
      scores: dbScores({ a: [3, 4, 5, 4], b: [4, 4, 4, 4] }),
    });
    expect(bundle.buildWatchRound(input, HOST)).toEqual(buildWatchRound(input, HOST));
  });
});
