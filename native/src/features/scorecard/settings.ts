/** Game settings + scorekeepers: pure edits (web GameSettingsSheet / ManageScorekeepersSheet, keep in step). */
import type { GameConfig } from '@/types/golf';

export const GAME_NAMES: Record<string, string> = {
  stroke: 'Stroke play', match: 'Match play', skins: 'Skins', nassau: 'Nassau', wolf: 'Wolf', bestball: 'Best ball',
  stableford: 'Stableford', vegas: 'Vegas', nines: 'Nines', defender: 'Defender', sixes: 'Sixes', quota: 'Quota',
  rabbit: 'Rabbit', house: 'House game', custom: 'Custom game',
};

export function gameName(g: GameConfig): string {
  if (g.type === 'custom') return (g as { spec?: { name?: string } }).spec?.name || 'Custom game';
  return GAME_NAMES[g.type] ?? g.type;
}

export type Toggle = 'carryover' | 'autoPress' | 'useNet';

/** Which switches a game shows. */
export function togglesFor(g: GameConfig): Toggle[] {
  const t: Toggle[] = [];
  if (g.type === 'skins' || g.type === 'wolf' || g.type === 'vegas') t.push('carryover');
  if (g.type === 'nassau') t.push('autoPress');
  if (g.type !== 'stroke' && g.type !== 'house' && g.type !== 'custom') t.push('useNet');
  return t;
}

export function updateGame(games: GameConfig[], index: number, patch: Partial<GameConfig>): GameConfig[] {
  return games.map((g, i) => i === index ? { ...g, ...patch } : g);
}

export function clampStake(v: number): number {
  if (!Number.isFinite(v) || v < 0) return 0;
  return Math.min(500, Math.round(v * 100) / 100);
}

export const MAX_ADDITIONAL_SCOREKEEPERS = 1;

/** New scorekeeper_ids, or an error. Creator is always a scorekeeper and isn't listed. */
export function toggleScorekeeper(ids: string[], profileId: string | null | undefined, on: boolean): { ids: string[] } | { error: string } {
  if (!profileId) return { error: 'Guest players can\'t be scorekeepers' };
  if (on) {
    if (ids.includes(profileId)) return { ids };
    if (ids.length >= MAX_ADDITIONAL_SCOREKEEPERS) return { error: 'Maximum of 2 scorekeepers per round' };
    return { ids: [...ids, profileId] };
  }
  return { ids: ids.filter(i => i !== profileId) };
}
