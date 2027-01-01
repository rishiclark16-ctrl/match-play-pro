/**
 * The scoring choices a group can change at setup. The defaults are the ones in
 * docs/scoring-rules.md; only a choice that differs is stored on a game.
 */
import type { GameConfig } from '@/types/golf';

export interface RuleOptions {
  /** Share of the handicap everyone gets, for the whole round (rule 6). */
  handicapPct: number;
  nassauScoring: 'holes' | 'strokes';
  /** Skins, Stableford, Wolf, Vegas, Nines and Defender. Matches are always off the low man. */
  strokesFrom: 'full' | 'low';
  netBirdies: boolean;
  sixesPayout: 'segment' | 'per_hole';
}

export const DEFAULT_RULE_OPTIONS: RuleOptions = {
  handicapPct: 100, nassauScoring: 'holes', strokesFrom: 'full', netBirdies: false, sixesPayout: 'segment',
};

type GameType = GameConfig['type'];
const FULL_STROKE_GAMES: GameType[] = ['skins', 'stableford', 'wolf', 'vegas', 'nines', 'defender'];
/** Scored with handicaps by these options. A house game has its own handicap rules. */
const HANDICAP_GAMES: GameType[] = [...FULL_STROKE_GAMES, 'match', 'nassau', 'sixes', 'bestball', 'custom'];

export function applyRuleOptions(games: GameConfig[], o: RuleOptions): GameConfig[] {
  return games.map(g => ({
    ...g,
    ...(o.handicapPct !== 100 && HANDICAP_GAMES.includes(g.type) && { handicapPct: o.handicapPct }),
    ...(o.strokesFrom === 'low' && FULL_STROKE_GAMES.includes(g.type) && { strokesFrom: 'low' as const }),
    ...(g.type === 'nassau' && o.nassauScoring === 'strokes' && { nassauScoring: 'strokes' as const }),
    ...(g.type === 'vegas' && o.netBirdies && { netBirdies: true }),
    ...(g.type === 'sixes' && o.sixesPayout === 'per_hole' && { sixesPayout: 'per_hole' as const }),
  }));
}

export interface RuleChoice {
  key: keyof RuleOptions;
  label: string;
  choices: { value: RuleOptions[keyof RuleOptions]; label: string }[];
  hint?: string;
}

/** The choices that change something for these games. */
export function ruleChoicesFor(types: GameType[]): RuleChoice[] {
  const has = (list: GameType[]) => types.some(t => list.includes(t));
  const out: RuleChoice[] = [];
  if (has(HANDICAP_GAMES)) {
    out.push({
      key: 'handicapPct', label: 'Handicaps', hint: 'The USGA recommends 90% for team matches.',
      choices: [{ value: 100, label: 'Full' }, { value: 90, label: '90%' }, { value: 80, label: '80%' }],
    });
  }
  if (has(FULL_STROKE_GAMES)) {
    out.push({
      key: 'strokesFrom', label: 'Strokes in side games', hint: 'Matches are always off the lowest handicap.',
      choices: [{ value: 'full', label: 'Everyone gets theirs' }, { value: 'low', label: 'Off the lowest' }],
    });
  }
  if (types.includes('nassau')) {
    out.push({ key: 'nassauScoring', label: 'Nassau is won on', choices: [{ value: 'holes', label: 'Holes won' }, { value: 'strokes', label: 'Total strokes' }] });
  }
  if (types.includes('vegas')) {
    out.push({ key: 'netBirdies', label: 'Vegas flips on', choices: [{ value: false, label: 'Gross birdies' }, { value: true, label: 'Net birdies' }] });
  }
  if (types.includes('sixes')) {
    out.push({ key: 'sixesPayout', label: 'Sixes pays', choices: [{ value: 'segment', label: 'Each six holes' }, { value: 'per_hole', label: 'Per hole up' }] });
  }
  return out;
}

/** What differs from the defaults, for the closed card: "90%, Total strokes". */
export const ruleOptionsSummary = (o: RuleOptions, types: GameType[]): string =>
  ruleChoicesFor(types).filter(c => o[c.key] !== DEFAULT_RULE_OPTIONS[c.key])
    .map(c => c.choices.find(x => x.value === o[c.key])?.label ?? `${o[c.key]}%`).join(', ');
