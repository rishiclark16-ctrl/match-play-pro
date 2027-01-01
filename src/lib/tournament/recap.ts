import type { TournamentView } from './board';
import type { Standing, TournamentFormat } from './types';
import { formatPrize } from './live';

const score = (s: Standing, f: TournamentFormat) => (f === 'stableford' ? `${s.points} pts`
  : `${s.toPar === 0 ? 'E' : s.toPar > 0 ? `+${s.toPar}` : `−${Math.abs(s.toPar)}`}${f === 'net' ? ' net' : ''}`);

/** A short, shareable story of the tournament, written from the results (no AI call, no made-up facts). */
export function recapText(name: string, format: TournamentFormat, v: TournamentView, final: boolean): string {
  const lines: string[] = [];
  const lead = v.overall.filter(s => s.place === 1);
  if (!lead.length) return `${name}: nobody has teed off yet.`;
  const second = v.overall.find(s => (s.place ?? 0) > 1);
  const who = lead.map(s => s.name).join(' and ');
  const margin = second ? Math.abs(second.rankValue - lead[0].rankValue) : 0;
  const unit = format === 'stableford' ? (margin === 1 ? 'point' : 'points') : (margin === 1 ? 'shot' : 'shots');
  lines.push(final
    ? `🏆 ${name}: ${who} ${lead.length > 1 ? 'tie' : 'wins'} at ${score(lead[0], format)}${second && lead.length === 1 ? `, ${margin} ${unit} clear of ${second.name}` : ''}.`
    : `⛳ ${name}: ${who} ${lead.length > 1 ? 'share' : 'leads'} at ${score(lead[0], format)}${second && lead.length === 1 ? `, ${margin} ${unit} ahead of ${second.name}` : ''}.`);
  if (v.flights.length > 1) for (const f of v.flights) {
    const w = f.standings.filter(s => s.place === 1);
    if (w.length) lines.push(`${f.name}: ${w.map(s => s.name).join(' & ')} (${score(w[0], format)})`);
  }
  if (v.teams?.length) {
    const t = v.teams.filter(s => s.place === 1);
    if (t.length) lines.push(`Team: ${t.map(s => s.name).join(' / ')} (${score(t[0], format)})`);
  }
  if (v.ryder) {
    const p = v.ryder.points;
    lines.push(`Ryder Cup: ${p.projectedA}–${p.projectedB}`);
  }
  if (v.skins?.wins.length) {
    const counts = new Map<string, { name: string; n: number }>();
    for (const w of v.skins.wins) counts.set(w.key, { name: w.name, n: (counts.get(w.key)?.n ?? 0) + 1 });
    lines.push(`Skins: ${[...counts.values()].sort((a, b) => b.n - a.n).map(x => `${x.name} ${x.n}`).join(', ')}${v.skins.perSkin ? ` (${formatPrize(v.skins.perSkin)} each)` : ''}`);
  }
  const won = v.contests.filter(c => c.winnerName);
  if (won.length) lines.push(won.map(c => `${c.contest.type === 'ctp' ? 'Closest' : 'Long drive'} #${c.hole}: ${c.winnerName}`).join(' · '));
  const money = [...v.winnings].sort((a, b) => b[1] - a[1]).slice(0, 3);
  if (final && money.length) {
    const nm = new Map(v.overall.map(s => [s.entrantKey, s.name]));
    lines.push(`Money: ${money.map(([k, m]) => `${nm.get(k) ?? ''} ${formatPrize(m)}`).join(', ')}`);
  }
  lines.push('Scored live on MATCH Golf.');
  return lines.join('\n');
}
