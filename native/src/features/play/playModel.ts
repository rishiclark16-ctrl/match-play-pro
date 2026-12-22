/**
 * Pure helpers for the native "say it and play" screen. The round logic itself
 * is shared (@/lib/roundPlan); this only maps a reviewed draft to createRound's
 * input, the way src/hooks/useRoundBuilder.ts teeOff does (keep in step).
 */
import type { RoundDraft } from '@/lib/roundPlan/buildDraft';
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
export type FixAction = { kind: 'apply'; fix: DraftFix } | { kind: 'course' } | { kind: 'stake'; key: string } | { kind: 'paywall' } | { kind: 'edit' } | { kind: 'unsupported' };

export function fixAction(f: DraftFix): FixAction {
  if (f.apply) return { kind: 'apply', fix: f };
  switch (f.open) {
    case 'course': return { kind: 'course' };
    case 'stake': return f.target ? { kind: 'stake', key: f.target } : { kind: 'unsupported' };
    case 'paywall': return { kind: 'paywall' };
    case 'edit': return { kind: 'edit' };
    default: return { kind: 'unsupported' }; // teams, builder: not built natively yet
  }
}

export const STAKE_QUICK = [1, 2, 5, 10, 20];
