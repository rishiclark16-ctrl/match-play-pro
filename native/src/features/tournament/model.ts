/** Pure view model for the tournament screens. Ranking and payouts come from @/lib/tournament. */
import { cardsFromRounds } from '@/lib/tournament/fromBoard';
import { buildLeaderboard } from '@/lib/tournament/leaderboard';
import { formatToPar } from '@/lib/tournament/share';
import type { TournamentBoard } from '@/lib/tournament/api';
import type { Standing, TournamentFormat } from '@/lib/tournament/types';

export const FORMATS: { id: TournamentFormat; label: string; hint: string }[] = [
  { id: 'net', label: 'Net', hint: 'Full handicaps, lowest net to par' },
  { id: 'gross', label: 'Gross', hint: 'Lowest score to par' },
  { id: 'stableford', label: 'Stableford', hint: 'Net points, most wins' },
];
export const FORMAT_LABEL: Record<TournamentFormat, string> = {
  net: 'Net stroke play', gross: 'Gross stroke play', stableford: 'Stableford',
};
export const FIELD_SIZES = [4, 8, 12, 16, 24];

export const cleanCode = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
export const cleanFee = (v: string) => v.replace(/[^0-9.]/g, '');
export const parseFee = (v: string) => Math.max(0, Math.min(10000, Number(v) || 0));

/** "$45", "$22.50". */
export const dollars = (n: number) => `$${n.toFixed(2).replace(/\.00$/, '')}`;

const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

/** One line per paid place; with no pot yet, the share only. */
export function payoutLines(pot: number, shares: number[]): { place: string; share: string; amount: string | null }[] {
  return shares.map((s, i) => ({
    place: ordinal(i + 1),
    share: `${Math.round(s * 100)}%`,
    amount: pot > 0 ? dollars(Math.floor(Math.round(pot * 100) * s) / 100) : null,
  }));
}

export function standingsOf(board: TournamentBoard): Standing[] {
  const t = board.tournament;
  return buildLeaderboard(cardsFromRounds(board.rounds, board.players, board.scores), {
    format: t.format, entryFee: t.entryFee, payouts: t.payouts,
  });
}

export interface StandingRow { key: string; position: string; name: string; detail: string; value: string; under: boolean; payout: string | null }

export function standingRow(s: Standing, format: TournamentFormat): StandingRow {
  const started = s.holesPlayed > 0;
  return {
    key: s.entrantKey,
    position: s.position || '–',
    name: s.name,
    detail: started ? `Thru ${s.holesPlayed} · ${s.gross} gross${format !== 'gross' ? ` · ${s.net} net` : ''}` : 'Not started',
    value: !started ? '' : format === 'stableford' ? String(s.points) : formatToPar(s.toPar),
    under: started && format !== 'stableford' && s.toPar < 0,
    payout: s.payout > 0 ? dollars(s.payout) : null,
  };
}
