import { describe, expect, test } from 'bun:test';
import { LEGACY_IMPORT_ENABLED, legacyScoresToQueues, legacySessionKey, mergeQueues, parseLegacySession } from './legacyImport';

describe('legacy import (Capacitor web view data)', () => {
  test('is off until the native reader exists', () => expect(LEGACY_IMPORT_ENABLED).toBe(false));
  test('session key matches supabase-js default for the project', () =>
    expect(legacySessionKey()).toBe('sb-puqgbsxabcyxrbwwoznn-auth-token'));

  test('reads the refresh token from a v2 session', () => {
    const raw = JSON.stringify({ access_token: 'a', refresh_token: 'refresh-123', user: { id: 'u1' } });
    expect(parseLegacySession(raw)).toEqual({ refreshToken: 'refresh-123', userId: 'u1' });
  });
  test('reads an old currentSession wrapper', () => {
    const raw = JSON.stringify({ currentSession: { refresh_token: 'refresh-old' }, expiresAt: 1 });
    expect(parseLegacySession(raw)).toEqual({ refreshToken: 'refresh-old', userId: null });
  });
  test('rejects missing, broken or empty data', () => {
    expect(parseLegacySession(null)).toBeNull();
    expect(parseLegacySession('not json')).toBeNull();
    expect(parseLegacySession('null')).toBeNull();
    expect(parseLegacySession(JSON.stringify({ refresh_token: '' }))).toBeNull();
  });

  test('turns unsynced scores into per-round queues, latest per hole', () => {
    const q = legacyScoresToQueues([
      { roundId: 'r1', playerId: 'p1', holeNumber: 3, strokes: 5, timestamp: 10, synced: 0 },
      { roundId: 'r1', playerId: 'p1', holeNumber: 3, strokes: 4, timestamp: 20, synced: 0 },
      { roundId: 'r1', playerId: 'p2', holeNumber: 3, strokes: 6, timestamp: 5, synced: 1 },
      { roundId: 'r2', playerId: 'p1', holeNumber: 1, strokes: 3, timestamp: 1, synced: 0 },
      { roundId: 'r2', playerId: 'p1', holeNumber: 19, strokes: 3, timestamp: 1, synced: 0 },
      { roundId: 'r2', playerId: 'p1', holeNumber: 2, strokes: 0, timestamp: 1, synced: 0 },
      { roundId: 5, playerId: 'p1', holeNumber: 2, strokes: 4 },
    ]);
    expect(q).toEqual({
      r1: [{ roundId: 'r1', playerId: 'p1', holeNumber: 3, strokes: 4, at: 20 }],
      r2: [{ roundId: 'r2', playerId: 'p1', holeNumber: 1, strokes: 3, at: 1 }],
    });
  });

  test('a newer native entry beats an older legacy one', () => {
    const native = [{ roundId: 'r', playerId: 'p', holeNumber: 1, strokes: 4, at: 100 }];
    const legacy = [{ roundId: 'r', playerId: 'p', holeNumber: 1, strokes: 7, at: 50 },
      { roundId: 'r', playerId: 'p', holeNumber: 2, strokes: 5, at: 50 }];
    expect(mergeQueues(native, legacy)).toEqual([native[0], legacy[1]]);
  });
});
