import type { Standing, TournamentCard } from './types';

export const FLIGHT_NAMES = ['A', 'B', 'C', 'D'];

/**
 * Splits the field into `n` flights of near-equal size by handicap index (lowest
 * in A). A player with no handicap goes to the last flight.
 */
export function assignFlights(entrants: { key: string; handicap?: number | null }[], n: number): Map<string, number> {
  const out = new Map<string, number>();
  const k = Math.max(1, Math.min(4, Math.round(n)));
  const sorted = [...entrants].sort((a, b) => (a.handicap ?? 99) - (b.handicap ?? 99) || a.key.localeCompare(b.key));
  const size = Math.ceil(sorted.length / k);
  sorted.forEach((e, i) => out.set(e.key, Math.min(k - 1, Math.floor(i / Math.max(1, size)))));
  return out;
}

/** Entrants with the handicap of their first card. */
export function entrantsOf(cards: TournamentCard[]): { key: string; name: string; handicap?: number }[] {
  const seen = new Map<string, { key: string; name: string; handicap?: number }>();
  for (const c of cards) if (!seen.has(c.entrantKey)) seen.set(c.entrantKey, { key: c.entrantKey, name: c.name, handicap: c.handicap });
  return [...seen.values()];
}

/** Handicap range of a flight, e.g. "0–9.4". */
export function flightRange(standings: Standing[], cards: TournamentCard[]): string {
  const keys = new Set(standings.map(s => s.entrantKey));
  const h = cards.filter(c => keys.has(c.entrantKey) && c.handicap != null).map(c => c.handicap as number);
  if (!h.length) return '';
  const lo = Math.min(...h), hi = Math.max(...h);
  return lo === hi ? `${lo}` : `${lo}–${hi}`;
}
