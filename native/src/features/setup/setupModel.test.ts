import { describe, expect, mock, test } from 'bun:test';
import { TIER_LIMITS } from '../subscription/model';
import type { SetupState } from './setupModel';

// ../src files resolve @/lib/logger with the web tsconfig (Sentry, Capacitor): stub it.
mock.module('@/lib/logger', () => ({ logger: { info() {}, warn() {}, error() {}, debug() {} } }));
mock.module('../../../../src/lib/logger', () => ({ logger: { info() {}, warn() {}, error() {}, debug() {} } }));
const { buildSetupGames, canAddPlayer, guestCount, initialSetup, playerGate, proBlock, setupProblem, toCreateInput } = await import('./setupModel');

let n = 0;
const id = () => `g${++n}`;
const me = { key: 'me', name: 'Sam', handicap: 8, profileId: 'u-sam' };
function four(): SetupState {
  const s = initialSetup(me);
  s.players = [me, { key: 'j', name: 'Jack', handicap: 12, profileId: 'u-jack' }, { key: 'p', name: 'Pat', handicap: null }, { key: 't', name: 'Tim', handicap: 18 }];
  s.course = { id: 'c1', club_name: 'Sonoma Gc', course_name: 'Sonoma Gc', tees: { male: [] } } as never;
  s.tee = { tee_name: 'II', slope_rating: 130, course_rating: 71, holes: Array.from({ length: 18 }, () => ({ par: 4 })) };
  return s;
}

describe('setupModel', () => {
  test('player-count gates mirror FormatStep', () => {
    expect(playerGate('vegas', 3)).not.toBeNull();
    expect(playerGate('vegas', 4)).toBeNull();
    expect(playerGate('nines', 3)).toBeNull();
    expect(playerGate('wolf', 2)).not.toBeNull();
    expect(playerGate('defender', 4)).toBeNull();
  });
  test('Pro gating from TIER_LIMITS', () => {
    expect(proBlock('skins', TIER_LIMITS.free)).toBeNull();
    expect(proBlock('nassau', TIER_LIMITS.free)).toBe('Nassau');
    expect(proBlock('nassau', TIER_LIMITS.pro)).toBeNull();
    expect(canAddPlayer(4, TIER_LIMITS.free)).toBe(false);
    expect(canAddPlayer(4, TIER_LIMITS.pro)).toBe(true);
  });
  test('every game is net; Nassau with 4 becomes a custom game', () => {
    const s = four();
    s.games.nassau.on = true; s.games.skins.on = true; s.games.sixes.on = true; s.games.nines.on = true;
    const g = buildSetupGames(s, id);
    expect(g.every(x => x.useNet)).toBe(true);
    expect(g.map(x => x.type).sort()).toEqual(['custom', 'sixes', 'skins']);
  });
  test('a saved AI format is played as a house game', () => {
    const s = four();
    s.format = { id: 'f1', ownerId: 'me', name: 'Saturday Nassau', description: '', isPublic: false, version: 1, createdAt: '', updatedAt: '',
      activePrimitives: [{ id: 'format_nassau', value: null }, { id: 'settlement_unit_value', value: 5 }] };
    const h = buildSetupGames(s, id).find(x => x.type === 'house')!;
    expect(h.houseGameId).toBe('f1');
    expect(h.stakes).toBe(5);
  });
  test('team match options are stored and teams use player keys', () => {
    const s = four();
    s.matchPlay = true; s.matchFormat = 'fourball'; s.teamA = ['me', 'j']; s.teamScoring = 'aggregate'; s.matchPayout = 'per_hole';
    const m = buildSetupGames(s, id).find(x => x.type === 'match')!;
    expect(m.matchPlayFormat).toBe('fourball');
    expect(m.teamScoring).toBe('aggregate');
    expect(m.matchPayout).toBe('per_hole');
    expect(m.matchPlayTeams?.[1].playerIds).toEqual(['p', 't']);
  });
  test('create input', () => {
    const s = four();
    expect(setupProblem(s)).toBeNull();
    const input = toCreateInput(s, 'cid', id);
    expect(input.courseName).toBe('Sonoma Gc (II)');
    expect(input.holeInfo).toHaveLength(18);
    expect(input.slope).toBe(130);
    expect(input.players.map(p => p.localId)).toEqual(['me', 'j', 'p', 't']);
    expect(guestCount(s)).toBe(2);
    expect(setupProblem(initialSetup(me))).toBe('Pick a course');
  });
});
