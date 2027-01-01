import type { Standing, TournamentCard } from './types';

/**
 * Position changes since the last board: +2 = moved up two places, -1 = dropped one.
 * Players who just teed off, or who have no place yet, show no arrow.
 */
export function placeChanges(prev: Map<string, number> | null, standings: Standing[]): Map<string, number> {
  const out = new Map<string, number>();
  if (!prev) return out;
  for (const s of standings) {
    const before = prev.get(s.entrantKey);
    if (s.place == null || before == null) continue;
    if (before !== s.place) out.set(s.entrantKey, before - s.place);
  }
  return out;
}

/** Each player's place now, to compare with the next board. */
export function placesOf(standings: Standing[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const s of standings) if (s.place != null) m.set(s.entrantKey, s.place);
  return m;
}

/** Prize per place, the same split the leaderboard pays ("1st $120"). */
export function prizeLadder(pot: number, shares: number[]): { place: number; amount: number }[] {
  if (pot <= 0) return [];
  const cents = Math.round(pot * 100);
  const prizes = shares.map(s => Math.floor(cents * s));
  const sum = prizes.reduce((a, b) => a + b, 0);
  if (prizes.length && sum < cents) prizes[0] += cents - sum;
  return prizes.map((c, i) => ({ place: i + 1, amount: c / 100 })).filter(p => p.amount > 0);
}

export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** "$120", "$7.50". */
export function formatPrize(amount: number): string {
  return `$${amount.toFixed(2).replace(/\.00$/, '')}`;
}

/** The tournament is over when it's marked complete, or every group's round is. */
export function isFinal(status: string, roundStatuses: string[]): boolean {
  return status === 'complete' || (roundStatuses.length > 0 && roundStatuses.every(s => s === 'complete'));
}

/** Gap to the leader ("2 shots back", "Leading", "Tied for the lead"). */
export function gapToLead(me: Standing, standings: Standing[], stableford: boolean): string {
  const lead = standings.find(s => s.place === 1);
  if (!lead || me.place == null) return 'Not started';
  if (me.place === 1) return standings.filter(s => s.place === 1).length > 1 ? 'Tied for the lead' : 'Leading';
  const gap = Math.abs(me.rankValue - lead.rankValue);
  const unit = stableford ? (gap === 1 ? 'point' : 'points') : (gap === 1 ? 'shot' : 'shots');
  return `${gap} ${unit} back`;
}

/** Every card belonging to one entrant (several days = several cards). */
export function cardsFor(cards: TournamentCard[], entrantKey: string): TournamentCard[] {
  return cards.filter(c => c.entrantKey === entrantKey);
}
