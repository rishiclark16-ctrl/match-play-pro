import { describe, expect, it } from 'bun:test';
import { routeForNotification } from './routes';

describe('routeForNotification', () => {
  it('opens the round for roundId', () => {
    expect(routeForNotification({ roundId: 'r1', route: '/round/r1' })).toBe('/round/r1');
  });
  it('opens the watch party', () => {
    expect(routeForNotification({ type: 'watch_party', roundId: 'abc-1', route: '/watch/abc-1' })).toBe('/watch/abc-1');
    expect(routeForNotification({ route: '/watch/abc-1' })).toBe('/watch/abc-1');
  });
  it('reads a round from route alone, dropping query/sub-paths', () => {
    expect(routeForNotification({ route: '/round/r9/complete?x=1' })).toBe('/round/r9');
  });
  it('opens social, groups, profiles and tournaments', () => {
    expect(routeForNotification({ route: '/social?tab=friends', friendId: 'u' })).toBe('/social?tab=friends');
    expect(routeForNotification({ route: '/groups' })).toBe('/social?tab=groups');
    expect(routeForNotification({ route: '/groups/g1' })).toBe('/groups/g1');
    expect(routeForNotification({ route: '/tournament/t1' })).toBe('/tournament/t1');
  });
  it('sends unknown screens home', () => {
    expect(routeForNotification({ route: '/my-formats' })).toBe('/');
  });
  it('ignores junk', () => {
    expect(routeForNotification(null)).toBeNull();
    expect(routeForNotification({})).toBeNull();
    expect(routeForNotification({ route: 'https://evil.example' })).toBeNull();
    expect(routeForNotification({ roundId: '../x' })).toBeNull();
    expect(routeForNotification({ roundId: 5 })).toBeNull();
  });
});
