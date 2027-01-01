import type { TournamentCard } from './types';

export interface SkinWin { day: string; hole: number; key: string; name: string; score: number }

/**
 * Field skins: on each hole of each day, the single lowest score in the whole
 * field wins a skin (ties: nobody). The skins pot is split evenly per skin.
 * Only holes everyone that day has finished count, so a late group can still tie.
 */
export function fieldSkins(cards: TournamentCard[], net: boolean, pot: number): { wins: SkinWin[]; perSkin: number; byKey: Map<string, number> } {
  const days = new Map<string, TournamentCard[]>();
  for (const c of cards) days.set(c.day ?? '', [...(days.get(c.day ?? '') ?? []), c]);
  const wins: SkinWin[] = [];
  for (const [day, list] of [...days].sort(([a], [b]) => a.localeCompare(b))) {
    const holes = Math.max(...list.map(c => c.pars.length));
    for (let h = 0; h < holes; h++) {
      if (list.some(c => c.gross[h] == null || (c.gross[h] as number) <= 0)) continue;
      const scores = list.map(c => ({ c, v: (c.gross[h] as number) - (net ? c.strokes[h] ?? 0 : 0) }));
      const low = Math.min(...scores.map(x => x.v));
      const at = scores.filter(x => x.v === low);
      if (at.length === 1) wins.push({ day, hole: h + 1, key: at[0].c.entrantKey, name: at[0].c.name, score: low });
    }
  }
  const cents = Math.round(pot * 100);
  const each = wins.length ? Math.floor(cents / wins.length) : 0;
  const byKey = new Map<string, number>();
  wins.forEach((w, i) => {
    const extra = i < cents - each * wins.length ? 1 : 0;
    byKey.set(w.key, (byKey.get(w.key) ?? 0) + (each + extra) / 100);
  });
  return { wins, perSkin: each / 100, byKey };
}
