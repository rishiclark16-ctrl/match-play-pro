import { describe, it, expect } from 'bun:test';
import { redirectPath, routeForDeepLink } from './deepLinks';

describe('routeForDeepLink', () => {
  const cases: [string, string][] = [
    ['matchgolf://play', '/play'],
    ['matchgolf://round/ab-12', '/round/ab-12'],
    ['matchgolf://round/ab-12/leaderboard', '/round/ab-12/leaderboard'],
    ['matchgolf://join?code=FARE42', '/join?code=FARE42'],
    ['matchgolf://join/FARE42', '/join?code=FARE42'],
    ['matchgolf://join', '/join'],
    ['matchgolf://tournament/T1', '/tournament/T1'],
    ['https://matchgolf.app/join?code=FARE42', '/join?code=FARE42'],
    ['https://matchgolf.app/round/abc', '/round/abc'],
    ['matchgolf://friends', '/social?tab=friends'],
    ['matchgolf://friends?add=AB12CD', '/social?tab=friends&add=AB12CD'],
    ['matchgolf://groups', '/social?tab=groups'],
    ['matchgolf://stats', '/stats'],
    ['matchgolf://new', '/new-round'],
    ['matchgolf://profile', '/profile'],
    ['matchgolf://', '/'],
  ];
  it('maps each link to its screen', () => {
    for (const [link, route] of cases) expect([link, routeForDeepLink(link)]).toEqual([link, route]);
  });

  it('leaves unknown links and plain paths to the router', () => {
    for (const p of ['matchgolf://engine-check', 'matchgolf://dev/ui', 'matchgolf://watch/r1', '/join?code=FARE42', 'exp+match-golf://expo-development-client/?url=x']) {
      expect(redirectPath(p)).toBe(p);
    }
  });
});
