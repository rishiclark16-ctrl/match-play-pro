import { describe, expect, test } from 'bun:test';
import { buildStatsView } from './statsModel';
import type { GolfStats } from '@/lib/computeUserStats';

const base: GolfStats = {
  holesWon: 20, holesPlayed: 80, matchesWon: 3, matchesPlayed: 4, totalMoneyWon: 42.5, bestCourse: { name: 'Sonoma GC', wins: 3 },
  hotHole: null, roundsPlayed: 5, scoreDistribution: { eagles: 0, birdies: 8, pars: 40, bogeys: 24, doubles: 8, total: 80 },
  avgScore: 84.25, longestWinStreak: 2, bestRound: { score: 79, courseName: 'Sonoma GC' }, bestPayout: null, mostSkins: null,
  scoreTrend: { delta: -1.5, improving: true },
};

describe('stats view', () => {
  test('tiles, distribution shares and records', () => {
    const v = buildStatsView(base);
    expect(v.empty).toBe(false);
    expect(v.money.label).toBe('+$42.50');
    const t = Object.fromEntries(v.tiles.map(x => [x.key, x]));
    expect(t.avg.value).toBe('84.3'); expect(t.avg.sub).toBe('▼ 1.5 lately');
    expect(t.matches.value).toBe('3/4'); expect(t.matches.sub).toBe('75%');
    expect(v.distribution.find(d => d.key === 'pars')!.share).toBe(0.5);
    expect(v.records.map(r => r.key)).toEqual(['bestRound', 'bestCourse']);
  });
  test('no rounds is empty', () => {
    const v = buildStatsView({ ...base, roundsPlayed: 0, matchesPlayed: 0, holesPlayed: 0, scoreDistribution: { eagles: 0, birdies: 0, pars: 0, bogeys: 0, doubles: 0, total: 0 } });
    expect(v.empty).toBe(true);
    expect(v.tiles.find(x => x.key === 'matches')!.sub).toBe('—');
  });
});
