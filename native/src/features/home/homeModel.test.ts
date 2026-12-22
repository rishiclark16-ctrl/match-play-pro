import { describe, expect, test } from 'bun:test';
import { splitHome, roundMeta } from './homeModel';
import type { RoundSummary } from '../../data';

const r = (id: string, status: string, thru = 0): RoundSummary => ({
  id, courseName: 'Sonoma', status, createdAt: '2026-12-01T10:00:00Z', holes: 18, playerNames: ['Sam', 'Tim'], thru,
});

describe('splitHome', () => {
  test('first live round is the hero', () => {
    const s = splitHome([r('a', 'active', 7), r('b', 'active'), r('c', 'complete')]);
    expect(s.live?.id).toBe('a');
    expect(s.recent.map(x => x.id)).toEqual(['b', 'c']);
  });
  test('no live round', () => {
    expect(splitHome([r('c', 'complete')]).live).toBeNull();
  });
  test('meta', () => {
    expect(roundMeta(r('a', 'active', 7))).toBe('Thru 7 of 18 · 2 players');
    expect(roundMeta(r('a', 'active'))).toBe('Not started · 2 players');
    expect(roundMeta(r('c', 'complete'))).toContain('18 holes · 2 players');
  });
});
