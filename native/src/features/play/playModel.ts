import { canTeeOff, type RoundDraft } from '@/lib/roundPlan/buildDraft';
/**
 * Pure helpers for the native "say it and play" screen. The round logic itself
 * is shared (@/lib/roundPlan); this only maps a reviewed draft to createRound's
 * input, the way src/hooks/useRoundBuilder.ts teeOff does (keep in step).
 */
import type { DraftFix } from '@/lib/roundPlan/types';
import { stakeLabel, GAME_LABEL } from '@/lib/roundPlan/games';
import type { GameConfig } from '@/types/golf';
import type { CreateRoundInput } from '../../data/createRoundRows';

export const EXAMPLES = [
  'Sonoma with Jack, Mike and Tim, $5 Nassau and skins',
  'Me vs Jack, $10 match play, full handicaps',
  'Foursome at Pebble, best ball match, $20 a man',
];

export function courseNameFor(d: RoundDraft): string {
  if (!d.course) return '';
  return d.tee ? `${d.course.name} (${d.tee.tee_name})` : d.course.name;
}

export function draftToCreateInput(d: RoundDraft, courseId: string): CreateRoundInput {
  const match = d.games.find(g => g.type === 'match');
  const bestball = d.games.find(g => g.type === 'bestball');
  return {
    courseId,
    courseName: courseNameFor(d),
    holes: d.holes,
    holeInfo: d.holeInfo,
    strokePlay: true,
    matchPlay: !!match,
    stakes: match?.stakes,
    slope: d.slope ?? undefined,
    rating: d.rating ?? undefined,
    handicapMode: 'auto',
    games: d.games,
    players: d.players.map(p => ({
      localId: p.key,
      name: p.name,
      handicap: p.handicap ?? undefined,
      profileId: p.profileId ?? undefined,
      teamId: bestball?.teams?.find(t => t.playerIds.includes(p.key))?.id,
    })),
  };
}

/** The game's name for the review list ("Nassau", or a custom game's own name). */
export function gameName(g: GameConfig): string {
  if (g.type === 'custom' && g.spec?.name) return g.spec.name;
  return (GAME_LABEL as Record<string, string>)[g.type] ?? g.type;
}

export function gameLine(g: GameConfig): string {
  const s = stakeLabel(g);
  return s ? `${gameName(g)} · ${s}` : gameName(g);
}

/** What a fix does on this screen: apply overrides, or open something. */
export type FixAction = { kind: 'apply'; fix: DraftFix } | { kind: 'course' } | { kind: 'stake'; key: string } | { kind: 'paywall' } | { kind: 'edit' } | { kind: 'teams'; key: string } | { kind: 'builder'; text: string } | { kind: 'unsupported' };

export function fixAction(f: DraftFix): FixAction {
  if (f.apply) return { kind: 'apply', fix: f };
  switch (f.open) {
    case 'course': return { kind: 'course' };
    case 'stake': return f.target ? { kind: 'stake', key: f.target } : { kind: 'unsupported' };
    case 'paywall': return { kind: 'paywall' };
    case 'edit': return { kind: 'edit' };
    case 'teams': return f.target ? { kind: 'teams', key: f.target } : { kind: 'unsupported' };
    case 'builder': return { kind: 'builder', text: f.target ?? '' };
    default: return { kind: 'unsupported' };
  }
}

export const STAKE_QUICK = [1, 2, 5, 10, 20];

/** The three 2v2 pairings of a foursome, first player's partner first (web TeamSheet). */
export function teamPairings(players: { key: string; name: string }[]): { label: string; sub: string; teams: [string[], string[]] }[] {
  if (players.length !== 4) return [];
  const first = (n: string) => n.split(' ')[0];
  const [a, ...rest] = players;
  return rest.map(p => {
    const others = rest.filter(o => o.key !== p.key);
    return { label: `${first(a.name)} & ${first(p.name)}`, sub: `vs ${others.map(o => first(o.name)).join(' & ')}`, teams: [[a.key, p.key], others.map(o => o.key)] };
  });
}

/** `ai_round_drafted` properties, as in the web's useRoundBuilder (codes and counts only). */
export function draftedProps(d: RoundDraft, source: string, ms: number): Record<string, string | number | boolean | string[]> {
  return {
    source,
    ms,
    issues: d.issues.length,
    issue_codes: [...new Set(d.issues.map(i => i.code ?? 'other'))],
    not_set_up: [...new Set(d.notes.map(n => n.why))],
    not_a_round: !!d.notARound,
    assumptions: d.assumptions.length,
    players: d.players.length,
    games: d.games.map(g => g.type),
    ready: canTeeOff(d),
  };
}
