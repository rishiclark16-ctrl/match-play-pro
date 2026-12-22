import { describe, expect, mock, test } from 'bun:test';
import * as shim from '../../shims/logger';
mock.module('../../../../src/lib/logger', () => shim);
mock.module('@/lib/logger', () => shim);

const { demoCompleteData } = await import('../scorecard/demo');
const { buildResults } = await import('./model');
const { askForReview, recordCompletedRound, reviewCandidate } = await import('./review');
const { rematchText } = await import('./rematch');

function memory() {
  const m = new Map<string, string>();
  return { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); } };
}
function sheet() {
  const s = { asked: 0, isAvailableAsync: async () => true, requestReview: async () => { s.asked++; } };
  return s;
}
const DAY = 86_400_000;

describe('review prompt', () => {
  test('only for a finished round I played in, with my real winnings', () => {
    const data = demoCompleteData();
    const done = { ...data, round: { ...data.round, status: 'complete' as const } };
    const { settlements } = buildResults(done);
    const sam = done.players.find(p => p.name.startsWith('Sam'))!;
    const withMe = { ...done, players: done.players.map(p => (p.id === sam.id ? { ...p, profileId: 'me' } : p)) };
    expect(reviewCandidate(withMe, settlements, 'me')!.netWinnings).toBeCloseTo(22, 2);
    expect(reviewCandidate(withMe, settlements, 'someone-else')).toBeNull();
    expect(reviewCandidate({ ...withMe, round: { ...withMe.round, status: 'active' as const } }, settlements, 'me')).toBeNull();
  });
  test('third round up money asks once, then waits 120 days', async () => {
    const storage = memory(), store = sheet();
    const win = { roundId: 'c', netWinnings: 5, solo: false };
    expect(await recordCompletedRound(storage, 'a')).toBe(1);
    expect(await recordCompletedRound(storage, 'a')).toBe(1);
    expect(await askForReview(win, 2, storage, store, DAY)).toBe(false);
    expect(await askForReview(win, 3, storage, store, DAY)).toBe(true);
    expect(await askForReview(win, 4, storage, store, 60 * DAY)).toBe(false);
    expect(await askForReview(win, 5, storage, store, 122 * DAY)).toBe(true);
    expect(store.asked).toBe(2);
    expect(await askForReview({ ...win, netWinnings: -1 }, 9, memory(), store)).toBe(false);
  });
});

describe('play it again', () => {
  test('says the course, the others and the games, leaving me out', () => {
    const data = demoCompleteData();
    const sam = data.players.find(p => p.name.startsWith('Sam'))!;
    const players = data.players.map(p => (p.id === sam.id ? { ...p, profileId: 'me' } : p));
    const text = rematchText({ ...data, players }, 'me')!;
    expect(text).toContain(' with ');
    expect(text).not.toContain(sam.name);
    for (const p of players.filter(p => p.id !== sam.id && !p.isGhost)) expect(text).toContain(p.name);
    expect(text).toContain('$');
  });
});
