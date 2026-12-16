import { describe, expect, it } from 'vitest';
import { routeForDeepLink } from './useDeepLinks';

describe('routeForDeepLink', () => {
  it('opens say-it-and-play from the In-App Event link', () => {
    expect(routeForDeepLink('matchgolf://play')).toBe('/play');
  });

  it('keeps the first segment of a custom-scheme link (iOS puts it in the host)', () => {
    expect(routeForDeepLink('matchgolf://round/abc-123')).toBe('/round/abc-123');
    expect(routeForDeepLink('matchgolf://join/FARE42')).toBe('/join?code=fare42');
  });

  it('reads web links by path', () => {
    expect(routeForDeepLink('https://matchgolf.app/round/abc-123')).toBe('/round/abc-123');
    expect(routeForDeepLink('https://matchgolf.app/join?code=FARE42')).toBe('/join?code=FARE42');
    expect(routeForDeepLink('https://matchgolf.app/play')).toBe('/play');
  });

  it('opens home for a bare link and ignores unknown ones', () => {
    expect(routeForDeepLink('matchgolf://')).toBe('/');
    expect(routeForDeepLink('matchgolf://nope')).toBeNull();
    expect(routeForDeepLink('not a url')).toBeNull();
  });

  it('opens a tournament leaderboard', () => {
    expect(routeForDeepLink('matchgolf://tournament/t-1')).toBe('/tournament/t-1');
  });
});
