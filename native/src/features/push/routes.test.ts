import { describe, expect, it } from 'bun:test';
import { routeForNotification } from './routes';

describe('routeForNotification', () => {
  it('opens the round for roundId', () => {
    expect(routeForNotification({ roundId: 'r1', route: '/round/r1' })).toBe('/round/r1');
  });
  it('opens the round for a watch party (no native watch screen yet)', () => {
    expect(routeForNotification({ type: 'watch_party', roundId: 'abc-1', route: '/watch/abc-1' })).toBe('/round/abc-1');
    expect(routeForNotification({ route: '/watch/abc-1' })).toBe('/round/abc-1');
  });
  it('reads a round from route alone, dropping query/sub-paths', () => {
    expect(routeForNotification({ route: '/round/r9/complete?x=1' })).toBe('/round/r9');
  });
  it('sends unknown screens home', () => {
    expect(routeForNotification({ route: '/social?tab=friends', friendId: 'u' })).toBe('/');
    expect(routeForNotification({ route: '/groups' })).toBe('/');
  });
  it('ignores junk', () => {
    expect(routeForNotification(null)).toBeNull();
    expect(routeForNotification({})).toBeNull();
    expect(routeForNotification({ route: 'https://evil.example' })).toBeNull();
    expect(routeForNotification({ roundId: '../x' })).toBeNull();
    expect(routeForNotification({ roundId: 5 })).toBeNull();
  });
});
