import { describe, it, expect } from 'vitest';
import type { GameConfig } from '@/types/golf';
import { holesToPlay } from '@/lib/holesToPlay';
import { matchTeams } from '@/lib/buildGamesFromToggles';
import { missingHandicaps, namesHave } from '@/lib/missingHandicaps';
import { applyRuleOptions, DEFAULT_RULE_OPTIONS, ruleChoicesFor, ruleOptionsSummary } from './ruleOptions';

const game = (type: GameConfig['type'], useNet = true): GameConfig => ({ id: type, type, stakes: 5, useNet });

describe('scoring choices at setup', () => {
  it('the defaults store nothing', () => {
    const games = [game('nassau'), game('vegas'), game('sixes')];
    expect(applyRuleOptions(games, DEFAULT_RULE_OPTIONS)).toEqual(games);
  });
  it('each choice lands only on the games it means something for', () => {
    const [match, skins, nassau, sixes, house] = applyRuleOptions(
      [game('match'), game('skins'), game('nassau'), game('sixes'), game('house')],
      { handicapPct: 90, strokesFrom: 'low', nassauScoring: 'strokes', netBirdies: true, sixesPayout: 'per_hole' },
    );
    expect(match).toEqual({ ...game('match'), handicapPct: 90 });
    expect(skins).toEqual({ ...game('skins'), handicapPct: 90, strokesFrom: 'low' });
    expect(nassau).toEqual({ ...game('nassau'), handicapPct: 90, nassauScoring: 'strokes' });
    expect(sixes).toEqual({ ...game('sixes'), handicapPct: 90, sixesPayout: 'per_hole' });
    expect(house).toEqual(game('house'));
  });
  it('only offers what applies, and sums up what changed', () => {
    expect(ruleChoicesFor(['match']).map(c => c.key)).toEqual(['handicapPct']);
    expect(ruleChoicesFor(['house'])).toEqual([]);
    expect(ruleOptionsSummary({ ...DEFAULT_RULE_OPTIONS, handicapPct: 75, nassauScoring: 'strokes' }, ['nassau'])).toBe('75%, Total strokes');
    expect(ruleOptionsSummary({ ...DEFAULT_RULE_OPTIONS, netBirdies: true }, ['nassau'])).toBe('');
  });
});

describe('missing handicaps', () => {
  const sam = { name: 'Sam', handicap: 8 }, tim = { name: 'Tim', handicap: undefined };
  it('asks only when strokes matter', () => {
    expect(missingHandicaps([sam, tim], [game('skins')])).toEqual([tim]);
    expect(missingHandicaps([sam, tim], [game('skins', false)])).toEqual([]);
    expect(missingHandicaps([tim, tim], [game('skins')])).toEqual([]); // nobody has one
    expect(missingHandicaps([{ name: 'Scratch', handicap: 0 }, sam], [game('skins')])).toEqual([]);
  });
  it('reads naturally', () => {
    expect(namesHave(['Tim'])).toBe('Tim has');
    expect(namesHave(['Tim', 'Sam', 'Jo'])).toBe('Tim, Sam and Jo have');
  });
});

describe('eighteen holes on a nine-hole course', () => {
  const nine = Array.from({ length: 9 }, (_, i) => ({ number: i + 1, par: i === 0 ? 5 : 4, handicap: 9 - i }));
  it('plays the nine twice, every hole and stroke index once', () => {
    const card = holesToPlay(nine, 18);
    expect(card.map(h => h.number)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
    expect([...card.map(h => h.handicap!)].sort((a, b) => a - b)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
    expect(card[9]).toMatchObject({ number: 10, par: 5 });
    // The hardest hole (9) takes the first two strokes, one each time round.
    expect([card[8].handicap, card[17].handicap]).toEqual([1, 2]);
  });
  it('leaves other cards alone', () => {
    expect(holesToPlay(nine, 9)).toEqual(nine);
    expect(holesToPlay(holesToPlay(nine, 18), 9)).toHaveLength(9);
  });
});

describe('match teams', () => {
  const four = ['a', 'b', 'c', 'd'].map(id => ({ id }));
  it('drops people who left and places people who joined', () => {
    expect(matchTeams(four, ['a', 'gone'], ['c'])).toEqual([['a', 'b'], ['c', 'd']]);
    expect(matchTeams(four, ['a', 'b', 'c'], ['d'])).toEqual([['a', 'b', 'c'], ['d']]);
  });
});
