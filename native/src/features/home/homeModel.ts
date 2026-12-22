import type { RoundSummary } from '../../data';

export interface HomeSections { live: RoundSummary | null; recent: RoundSummary[] }

/** Newest live round becomes the hero; everything else is "Recent". */
export function splitHome(rounds: RoundSummary[]): HomeSections {
  const live = rounds.find(r => r.status === 'active') ?? null;
  // Scheduled ('pending') rounds are listed under Social, Upcoming, as on the web.
  return { live, recent: rounds.filter(r => r !== live && r.status !== 'pending') };
}

export function roundMeta(r: RoundSummary): string {
  const players = r.playerNames.length === 1 ? '1 player' : `${r.playerNames.length} players`;
  if (r.status === 'active') return r.thru ? `Thru ${r.thru} of ${r.holes} · ${players}` : `Not started · ${players}`;
  const d = new Date(r.createdAt);
  const date = isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return [date, `${r.holes} holes`, players].filter(Boolean).join(' · ');
}
