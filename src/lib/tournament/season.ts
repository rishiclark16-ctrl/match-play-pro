import type { FinalResult } from './config';

/** Season points by finishing place; everyone who finished gets at least 10. */
export const SEASON_POINTS = [100, 80, 65, 55, 45, 40, 35, 30, 25, 20];

export interface SeasonRow { key: string; name: string; points: number; events: number; wins: number; money: number; place: number }

/** Standings for one league / series from its finished tournaments. */
export function seasonStandings(events: { results: FinalResult[] | null }[]): SeasonRow[] {
  const by = new Map<string, SeasonRow>();
  for (const e of events) for (const r of e.results ?? []) {
    if (!r.key) continue;
    const row = by.get(r.key) ?? { key: r.key, name: r.name, points: 0, events: 0, wins: 0, money: 0, place: 0 };
    row.events++;
    row.money += r.payout;
    if (r.place === 1) row.wins++;
    row.points += r.place != null ? (SEASON_POINTS[r.place - 1] ?? 10) : 0;
    row.name = r.name;
    by.set(r.key, row);
  }
  const rows = [...by.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || a.name.localeCompare(b.name));
  rows.forEach((r, i) => { r.place = rows.findIndex(o => o.points === r.points && o.wins === r.wins) + 1 || i + 1; });
  return rows;
}
