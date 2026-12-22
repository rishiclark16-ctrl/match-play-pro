/** Pure: filter + sections for the All rounds list. */
import type { RoundSummary } from '../../data/contracts';

export type RoundsFilter = 'all' | 'live' | 'finished';

export function filterRounds(rounds: RoundSummary[], f: RoundsFilter): RoundSummary[] {
  if (f === 'live') return rounds.filter(r => r.status === 'active');
  if (f === 'finished') return rounds.filter(r => r.status === 'complete');
  return rounds;
}

/** Finished rounds open the dashboard; live ones open the scorecard. */
export function roundHref(r: RoundSummary): { pathname: '/round/[id]' | '/round/[id]/dashboard'; params: { id: string } } {
  return r.status === 'complete' ? { pathname: '/round/[id]/dashboard', params: { id: r.id } } : { pathname: '/round/[id]', params: { id: r.id } };
}

/** Month headings ("December 2026") in newest-first order. */
export function groupByMonth(rounds: RoundSummary[]): Array<{ title: string; rounds: RoundSummary[] }> {
  const out: Array<{ title: string; rounds: RoundSummary[] }> = [];
  for (const r of rounds) {
    const d = new Date(r.createdAt);
    const title = isNaN(d.getTime()) ? 'Earlier' : d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const last = out[out.length - 1];
    if (last && last.title === title) last.rounds.push(r); else out.push({ title, rounds: [r] });
  }
  return out;
}
