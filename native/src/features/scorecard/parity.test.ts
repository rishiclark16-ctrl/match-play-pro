import { describe, expect, it } from 'bun:test';
import { betTemplates, canUseBet, whoPrompt, outcomeLine, newPropBet, propBetRow, betError } from './sideBets';
import { findNassauAutoPress, findBirdiePresses, pressRow, samePress } from './presses';
import { scorePushes, pressPush, friendsToNotify } from './notifications';
import { togglesFor, updateGame, clampStake, toggleScorekeeper } from './settings';
import type { GameConfig, PlayerWithScores, Score } from '@/types/golf';

const mkPlayer = (id: string, name: string, profileId: string | null, scores: [number, number][] = []): PlayerWithScores => ({
  id, name, profileId, orderIndex: 0, handicap: 0, teeColor: 'white',
  scores: scores.map(([h, s]) => ({ id: `${id}${h}`, playerId: id, holeNumber: h, strokes: s })),
  totalStrokes: 0, totalRelativeToPar: 0, holesPlayed: scores.length,
} as unknown as PlayerWithScores);

describe('side bets', () => {
  it('free gets CTP + longest drive; snake/custom need Pro', () => {
    expect(canUseBet('ctp', false)).toBe(true);
    expect(canUseBet('snake', false)).toBe(false);
    expect(canUseBet('snake', true)).toBe(true);
    expect(betTemplates().find(t => t.type === 'snake')).toMatchObject({ pro: true, penalty: true });
  });
  it('snake asks who 3-putted and the player pays', () => {
    expect(whoPrompt('snake')).toBe('Who 3-putted?');
    expect(whoPrompt('greenie')).toBe('Who won it?');
    expect(outcomeLine('snake', 'Sam', 2)).toBe('Sam pays $2 each');
  });
  it('builds the web row', () => {
    const b = newPropBet({ roundId: 'r', type: 'custom', holeNumber: 3, stakes: 5, description: ' Longest putt ', winnerId: 'p1', createdBy: 'u' });
    expect(propBetRow(b)).toMatchObject({ round_id: 'r', type: 'custom', hole_number: 3, stakes: 5, description: 'Longest putt', winner_id: 'p1', created_by: 'u' });
    expect(b.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(betError('custom', 5, '')).toBe('Say what the bet is');
    expect(betError('ctp', 0, '')).toBe('Pick an amount');
    expect(betError('ctp', 2, '')).toBeNull();
  });
});

describe('presses', () => {
  const sc = (p: string, h: number, s: number): Score => ({ id: p + h, playerId: p, holeNumber: h, strokes: s } as Score);
  it('auto-presses a 2-down player in a 2-player Nassau', () => {
    const scores = [sc('a', 1, 3), sc('b', 1, 4), sc('a', 2, 3), sc('b', 2, 4)];
    const players = [mkPlayer('a', 'Ann A', 'pa', [[1, 3], [2, 3]]), mkPlayer('b', 'Bob B', 'pb', [[1, 4], [2, 4]])];
    const round = { id: 'r', holes: 18, games: [{ type: 'nassau', stakes: 5, autoPress: true } as GameConfig] };
    const r = findNassauAutoPress(round, scores, players, []);
    expect(r?.press.initiatedBy).toBe('b');
    expect(r?.pressingName).toBe('Bob');
    expect(findNassauAutoPress({ ...round, games: [{ type: 'nassau', stakes: 5 } as GameConfig] }, scores, players, [])).toBeNull();
    expect(pressRow('r', r!.press)).toMatchObject({ round_id: 'r', initiated_by: 'b', start_hole: r!.press.startHole, stakes: 5 });
    expect(samePress(r!.press, { ...r!.press, id: 'x' })).toBe(true);
    expect(pressPush('r', players, 'Bob', 5, 3)?.profileIds).toEqual(['pa', 'pb']);
  });
  it('birdie press from a net birdie, max 3', () => {
    const round = { id: 'r', holes: 18, games: [{ type: 'house', stakes: 2 } as GameConfig] };
    const players = [mkPlayer('a', 'Ann', null, [[4, 3]]), mkPlayer('b', 'Bob', null, [[4, 4]])];
    const out = findBirdiePresses(round, 'birdie', 4, 4, players, []);
    expect(out.map(p => [p.initiatedBy, p.startHole, p.stakes])).toEqual([['a', 5, 2]]);
    expect(findBirdiePresses(round, 'birdie', 4, 4, players, out)).toEqual([]);
    expect(findBirdiePresses(round, 'down2', 4, 4, players, [])).toEqual([]);
  });
});

describe('notifications', () => {
  const players = [mkPlayer('a', 'Ann A', 'pa'), mkPlayer('b', 'Bob B', 'pb'), mkPlayer('c', 'Cy', null)];
  it('ace, eagle and score-entered-for-you', () => {
    expect(scorePushes({ roundId: 'r', userId: 'pa', players, hole: 7, par: 3, playerId: 'b', score: 1 }).map(p => p.type)).toEqual(['holeInOne', 'scoreEnteredForYou']);
    expect(scorePushes({ roundId: 'r', userId: 'pa', players, hole: 7, par: 5, playerId: 'a', score: 3 }).map(p => p.type)).toEqual(['eagleLogged']);
    expect(scorePushes({ roundId: 'r', userId: 'pa', userName: 'Ann A', players, hole: 2, par: 4, playerId: 'b', score: 5 })[0].body).toBe('Ann put you down for a 5 on #2');
  });
  it('notifies friends not in the round', () => {
    expect(friendsToNotify('pa', [{ user_id: 'pa', friend_id: 'pb' }, { user_id: 'x', friend_id: 'pa' }], players)).toEqual(['x']);
  });
});

describe('settings', () => {
  it('toggles and stakes', () => {
    expect(togglesFor({ type: 'nassau', stakes: 1 } as GameConfig)).toEqual(['autoPress', 'useNet']);
    expect(updateGame([{ type: 'skins', stakes: 1 } as GameConfig], 0, { stakes: 3 })[0].stakes).toBe(3);
    expect(clampStake(1000)).toBe(500);
    expect(toggleScorekeeper([], 'p', true)).toEqual({ ids: ['p'] });
    expect(toggleScorekeeper(['q'], 'p', true)).toEqual({ error: 'Maximum of 2 scorekeepers per round' });
    expect(toggleScorekeeper(['q'], null, true)).toHaveProperty('error');
  });
});

import { moneyByGame } from './breakdown';
describe('breakdown', () => {
  it('groups by game and hides empty games', () => {
    const g = moneyByGame({ throughHole: 3, final: false, players: [
      { id: 'a', name: 'A', total: 2, label: '', lines: [{ game: 'Skins', amount: 2 }] },
      { id: 'b', name: 'B', total: -2, label: '', lines: [{ game: 'Skins', amount: -2 }, { game: 'Side bets', amount: 0 }] },
    ] });
    expect(g.map(x => x.game)).toEqual(['Skins']);
    expect(g[0].rows.map(r => r.amount)).toEqual([2, -2]);
  });
});
