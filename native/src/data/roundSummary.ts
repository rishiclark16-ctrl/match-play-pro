/** Pure builder for the round list (Home): live first, then recent. */
import type { RoundSummary } from './contracts';

export interface SummaryRoundRow { id: string; course_name: string; status: string | null; created_at: string | null; holes: number }
export interface SummaryPlayerRow { round_id: string | null; name: string; order_index: number; is_ghost?: boolean | null }
export interface SummaryScoreRow { round_id: string | null; hole_number: number }

export function buildRoundSummaries(rounds: SummaryRoundRow[], players: SummaryPlayerRow[], scores: SummaryScoreRow[], limit = 20): RoundSummary[] {
  const seen = new Set<string>();
  const out: RoundSummary[] = [];
  for (const r of rounds) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    const names = players.filter(p => p.round_id === r.id && !p.is_ghost)
      .sort((a, b) => a.order_index - b.order_index).map(p => p.name);
    const holes = scores.filter(s => s.round_id === r.id).map(s => s.hole_number);
    out.push({
      id: r.id, courseName: r.course_name, status: r.status ?? 'active',
      createdAt: r.created_at ?? new Date(0).toISOString(), holes: r.holes,
      playerNames: names, thru: holes.length ? Math.max(...holes) : 0,
    });
  }
  const live = (s: RoundSummary) => (s.status === 'active' ? 0 : 1);
  return out.sort((a, b) => live(a) - live(b) || b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
}
