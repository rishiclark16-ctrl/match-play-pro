import type { Standing, TournamentCard, TournamentFormat } from './types';
import type { TeamMode, TeamScoring } from './config';
import { stablefordPoints } from './leaderboard';
import { allocateStrokes, scrambleHandicap } from './handicap';
import { countbackOf, rankAndPay } from './rank';

export interface TeamRule { mode: TeamMode; scoring: TeamScoring; counts: number }

/** Which team a card belongs to: the whole group, or seats 1–2 / 3–4 within it. */
export function teamKeyOf(card: TournamentCard, mode: TeamMode): string | null {
  if (mode === 'none') return null;
  if (mode === 'group') return `g:${card.roundId}`;
  return `p:${card.roundId}:${Math.floor((card.seat ?? 0) / 2)}`;
}

const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;

/**
 * Team leaderboard. Best ball: the lowest `counts` net (or gross) scores on each
 * hole add up; a hole counts once that many partners have scored. Scramble: one
 * score per hole (the lowest entered) with a team handicap. Team total: every
 * partner's score adds, once all have scored the hole.
 */
export function buildTeamLeaderboard(
  cards: TournamentCard[], rule: TeamRule, format: TournamentFormat,
  pot: number, shares: number[], useCountback: boolean,
): Standing[] {
  // Teams form per day: the same pair on two days is one team.
  const groups = new Map<string, TournamentCard[]>();
  for (const c of cards) {
    const k = teamKeyOf(c, rule.mode);
    if (!k) continue;
    groups.set(k, [...(groups.get(k) ?? []), c]);
  }
  const stableford = format === 'stableford';
  const net = format !== 'gross';
  const list: Standing[] = [];
  for (const [key, members] of groups) {
    const ref = members[0];
    const holes = ref.pars.length;
    const need = rule.scoring === 'aggregate' ? members.length : rule.scoring === 'scramble' ? 1 : Math.min(rule.counts, members.length);
    const teamStrokes = rule.scoring === 'scramble' && net
      ? allocateStrokes(scrambleHandicap(members.map(m => m.strokes.reduce((a, b) => a + b, 0))), ref.si ?? ref.pars.map((_, i) => i + 1))
      : null;
    const s: Standing = {
      entrantKey: key, name: members.map(m => firstName(m.name)).join(' & '), position: '', place: null,
      holesPlayed: 0, gross: 0, net: 0, toPar: 0, points: 0, rankValue: 0, payout: 0,
    };
    let parSum = 0;
    const perHole: number[] = [];
    let complete = true;
    for (let h = 0; h < holes; h++) {
      const par = ref.pars[h] ?? 4;
      const entries = members.flatMap(m => {
        const g = m.gross[h];
        if (g == null || g <= 0) return [];
        const n = teamStrokes ? g - teamStrokes[h] : g - (net ? m.strokes[h] ?? 0 : 0);
        return [{ g, n }];
      });
      if (entries.length < need) { complete = false; continue; }
      const chosen = rule.scoring === 'scramble'
        ? [entries.reduce((a, b) => (a.g <= b.g ? a : b))]
        : [...entries].sort((a, b) => (net ? a.n - b.n : a.g - b.g)).slice(0, need);
      s.holesPlayed++;
      const g = chosen.reduce((a, b) => a + b.g, 0);
      const n = chosen.reduce((a, b) => a + b.n, 0);
      const pts = chosen.reduce((a, b) => a + stablefordPoints(b.n, par), 0);
      s.gross += g; s.net += n; s.points += pts;
      parSum += par * chosen.length;
      perHole.push(stableford ? -pts : (net ? n : g) - par * chosen.length);
    }
    s.toPar = stableford ? 0 : (net ? s.net : s.gross) - parSum;
    s.rankValue = stableford ? -s.points : s.toPar;
    if (complete && perHole.length) s.countback = countbackOf(perHole);
    list.push(s);
  }
  return rankAndPay(list, pot, shares, useCountback);
}
