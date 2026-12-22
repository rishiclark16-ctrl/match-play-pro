/**
 * Pure results calculations: the final settlement through the round's last hole,
 * from computeRoundMoney (same as web settle-up). Ghost money is left off like web.
 */
import { computeRoundMoney, formatMoney, splitGhostMoney } from './engineBits';
import { buildExtras, type Extras } from './extras';
import type { NetSettlement } from './engineBits';
import type { RoundData } from '../../data/contracts';
import type { MoneyBreakdown, PlayerWithScores } from '../../engine';

export interface Standing { id: string; name: string; gross: number; net: number | null; toPar: number; thru: number; money: number; place: number }
export interface SettleRow { from: string; to: string; amount: number; label: string }
export interface GameLine { game: string; players: { id: string; name: string; amount: number }[] }
export interface Results {
  courseName: string;
  useNet: boolean;
  standings: Standing[];
  winners: Standing[];
  tie: boolean;
  settle: SettleRow[];
  /** Every payment incl. ghosts, as buildLedgerEntries expects (group tab). */
  settlements: NetSettlement[];
  extras: Extras;
  ghostPot: number;
  games: GameLine[];
  /** Real players' totals (ghosts left off). */
  totals: { id: string; name: string; amount: number }[];
}

const GAME_LABEL: Record<string, string> = {
  skins: 'Skins', nassau: 'Nassau', match: 'Match', wolf: 'Wolf', vegas: 'Vegas', nines: 'Nines',
  defender: 'Defender', sixes: 'Sixes', houseGame: 'House game', custom: 'Custom game', propBets: 'Side bets',
};

export const dollars = (n: number) => `$${n.toFixed(2).replace(/\.00$/, '')}`;

export function buildResults(data: RoundData): Results {
  const m = computeRoundMoney({ round: data.round, players: data.players, scores: data.scores, presses: data.presses, propBets: data.propBets });
  const ghostIds = new Set(data.players.filter(p => p.isGhost).map(p => p.id));
  const useNet = m.players.some(p => p.totalNetStrokes != null && p.totalNetStrokes !== p.totalStrokes);
  const key = (p: PlayerWithScores) => (useNet ? (p.totalNetStrokes ?? p.totalStrokes) : p.totalStrokes);
  const real = m.players.filter(p => !ghostIds.has(p.id));
  const sorted = [...real].sort((a, b) => (b.holesPlayed > 0 ? 1 : 0) - (a.holesPlayed > 0 ? 1 : 0) || key(a) - key(b));
  const standings: Standing[] = [];
  sorted.forEach((p, i) => {
    const place = i > 0 && key(p) === key(sorted[i - 1]) ? standings[i - 1].place : i + 1;
    standings.push({
      id: p.id, name: p.name, gross: p.totalStrokes, net: p.totalNetStrokes ?? null, toPar: p.totalRelativeToPar,
      thru: p.holesPlayed, money: m.totals.get(p.id) ?? 0, place,
    });
  });
  const winners = standings.filter(s => s.place === 1 && s.thru > 0);
  const { potAmount, realSettlements } = splitGhostMoney(m.settlements, ghostIds);
  const settle = realSettlements.map(s => ({ from: s.fromPlayerName, to: s.toPlayerName, amount: s.amount, label: dollars(s.amount) }));
  const games: GameLine[] = [];
  for (const k of Object.keys(GAME_LABEL)) {
    const players = real.map(p => ({ id: p.id, name: p.name, amount: ((m.breakdown.get(p.id) ?? {}) as Partial<MoneyBreakdown>)[k as keyof MoneyBreakdown] ?? 0 }));
    if (players.some(p => Math.abs(p.amount) > 0.004)) games.push({ game: GAME_LABEL[k], players });
  }
  return {
    courseName: data.round.courseName, useNet, standings, winners, tie: winners.length > 1, settle, ghostPot: potAmount, games,
    settlements: m.settlements, extras: buildExtras(data, m),
    totals: real.map(p => ({ id: p.id, name: p.name, amount: m.totals.get(p.id) ?? 0 })),
  };
}

/** Plain text for the share sheet (no browser APIs; same content as web shareText). */
export function resultsShareText(r: Results): string {
  const lines = [`⛳ ${r.courseName}`];
  if (r.winners.length) lines.push(r.tie ? `🤝 Tied: ${r.winners.map(w => w.name).join(' & ')}` : `🏆 ${r.winners[0].name} wins`);
  lines.push('', ...r.standings.map(s => `${s.place}. ${s.name} ${s.gross}${s.net != null && s.net !== s.gross ? ` (net ${s.net})` : ''}`));
  if (r.settle.length) lines.push('', 'Settle up:', ...r.settle.map(s => `${s.from} pays ${s.to} ${s.label}`));
  else lines.push('', 'All square: nobody owes anything.');
  lines.push('', 'Scored with MATCH Golf');
  return lines.join('\n');
}

export { formatMoney };
