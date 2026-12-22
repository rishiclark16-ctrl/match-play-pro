import { describe, it, expect } from 'bun:test';
import { createAnalytics, isNewSignUp, analyticsEnabled, track, type AnalyticsClient } from './analytics';

function setup(over: { key?: string; enabled?: boolean } = {}) {
  const calls: unknown[][] = [];
  let loads = 0;
  const client: AnalyticsClient = {
    capture: (e, p) => { calls.push(['capture', e, p]); },
    identify: (id) => { calls.push(['identify', id]); },
    reset: () => { calls.push(['reset']); },
  };
  const a = createAnalytics({ key: 'k', host: 'h', enabled: true, ...over }, () => { loads++; return client; });
  return { a, calls, loads: () => loads };
}

describe('native analytics', () => {
  it('does nothing without a key or when disabled', () => {
    for (const over of [{ key: '' }, { enabled: false }]) {
      const { a, calls, loads } = setup(over);
      a.init(); a.track('x'); a.identify('u'); a.trackHoleScored('r', 1);
      expect(calls.length).toBe(0);
      expect(loads()).toBe(0);
    }
  });

  it('the app instance is a no-op under tests (no native modules)', () => {
    track('x');
  });

  it('counts a scored hole once per round', () => {
    const { a, calls } = setup();
    a.trackHoleScored('r1', 1);
    a.trackHoleScored('r1', 1);
    a.trackHoleScored('r1', 2);
    a.trackHoleScored('r2', 1);
    expect(calls.length).toBe(3);
    expect(calls[0]).toEqual(['capture', 'round_hole_scored', { round_id: 'r1', hole_number: 1 }]);
  });

  it('identifies once, and resets on sign out or account change', () => {
    const { a, calls } = setup();
    a.identify(null);
    a.identify('u1');
    a.identify('u1');
    a.identify(null);
    a.identify('u2');
    expect(calls).toEqual([['identify', 'u1'], ['reset'], ['identify', 'u2']]);
  });

  it('sends round_created with ids and counts only', () => {
    const { a, calls } = setup();
    a.trackRoundCreated({ roundId: 'r', guests: 2, holes: 18, playerCount: 4, gameTypes: ['skins'], hasStakes: true });
    expect(calls[0]).toEqual(['capture', 'round_created',
      { round_id: 'r', guests: 2, holes: 18, player_count: 4, game_types: ['skins'], has_stakes: true }]);
  });

  it('a throwing SDK never reaches the caller', () => {
    const a = createAnalytics({ key: 'k', host: 'h', enabled: true }, () => { throw new Error('no native'); });
    a.track('x');
  });

  it('tells a sign up from a sign in', () => {
    const t = '2026-12-22T10:00:00Z';
    expect(isNewSignUp({ created_at: t, last_sign_in_at: '2026-12-22T10:00:05Z' })).toBe(true);
    expect(isNewSignUp({ created_at: '2026-01-01T00:00:00Z', last_sign_in_at: t })).toBe(false);
    expect(isNewSignUp(null)).toBe(false);
  });

  it('is off in development and against the local fake backend', () => {
    expect(analyticsEnabled(false, undefined)).toBe(true);
    expect(analyticsEnabled(false, 'https://x.supabase.co')).toBe(true);
    expect(analyticsEnabled(true, undefined)).toBe(false);
    expect(analyticsEnabled(false, 'http://127.0.0.1:54321')).toBe(false);
  });
});
