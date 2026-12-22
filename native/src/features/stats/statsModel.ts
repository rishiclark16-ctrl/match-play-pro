/** Pure: GolfStats (shared web aggregation) → what the Stats screen shows. */
import type { GolfStats } from '@/lib/computeUserStats';
import { formatMoney } from '@/lib/formatMoney';

export interface StatTile { key: string; label: string; value: string; sub?: string }
export interface DistBar { key: string; label: string; count: number; share: number }
export interface StatsView {
  empty: boolean;
  money: { amount: number; label: string };
  tiles: StatTile[];
  distribution: DistBar[];
  records: StatTile[];
}

const pct = (n: number, d: number) => (d > 0 ? `${Math.round((n / d) * 100)}%` : '—');

export function buildStatsView(s: GolfStats): StatsView {
  const d = s.scoreDistribution;
  const tiles: StatTile[] = [
    { key: 'rounds', label: 'Rounds', value: String(s.roundsPlayed) },
    { key: 'avg', label: 'Avg score', value: s.avgScore != null ? String(Math.round(s.avgScore * 10) / 10) : '—',
      sub: s.scoreTrend ? `${s.scoreTrend.improving ? '▼' : '▲'} ${Math.abs(s.scoreTrend.delta).toFixed(1)} lately` : undefined },
    { key: 'matches', label: 'Matches won', value: `${s.matchesWon}/${s.matchesPlayed}`, sub: pct(s.matchesWon, s.matchesPlayed) },
    { key: 'holes', label: 'Holes won', value: String(s.holesWon), sub: `${pct(s.holesWon, s.holesPlayed)} of ${s.holesPlayed}` },
    { key: 'streak', label: 'Best win streak', value: String(s.longestWinStreak) },
  ];
  const parts: Array<[string, string, number]> = [
    ['eagles', 'Eagles+', d.eagles], ['birdies', 'Birdies', d.birdies], ['pars', 'Pars', d.pars],
    ['bogeys', 'Bogeys', d.bogeys], ['doubles', 'Double+', d.doubles],
  ];
  const distribution = parts.map(([key, label, count]) => ({ key, label, count, share: d.total > 0 ? count / d.total : 0 }));
  const records: StatTile[] = [];
  if (s.bestRound) records.push({ key: 'bestRound', label: 'Best round', value: String(s.bestRound.score), sub: s.bestRound.courseName });
  if (s.bestPayout) records.push({ key: 'bestPayout', label: 'Best payout', value: formatMoney(s.bestPayout.amount), sub: s.bestPayout.courseName });
  if (s.mostSkins) records.push({ key: 'mostSkins', label: 'Most skins', value: String(s.mostSkins.count), sub: s.mostSkins.courseName });
  if (s.bestCourse) records.push({ key: 'bestCourse', label: 'Best course', value: s.bestCourse.name, sub: `${s.bestCourse.wins} wins` });
  if (s.hotHole) records.push({ key: 'hotHole', label: 'Hot hole', value: `#${s.hotHole.hole}`, sub: `${s.hotHole.course} · ${s.hotHole.wins} wins` });
  return {
    empty: s.roundsPlayed === 0,
    money: { amount: s.totalMoneyWon, label: formatMoney(s.totalMoneyWon) },
    tiles, distribution, records,
  };
}
