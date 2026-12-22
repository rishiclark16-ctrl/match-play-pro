/**
 * The sections around the settle-up: ghost pot entries, house game, custom rules,
 * junk bets and settlement notices. Keep in step with useRoundCompleteSettlements
 * (src/hooks/useRoundCompleteState.ts) and components/golf/results/RoundExtras.tsx,
 * whose logic is trapped in web hooks/JSX.
 */
import {
  buildConfig, gameSettlements, getPropBetIcon, getPropBetLabel, isCustomPrimitive, splitGhostMoney,
  type ActivePrimitive, type RoundMoney,
} from './engineBits';
import type { RoundData } from '../../data/contracts';

const JUNK_TYPES: ReadonlySet<string> = new Set(['greenie', 'sandie', 'barkie', 'oozle', 'chippy']);

export interface Transfer { from: string; to: string; amount: number }
export interface CustomRule { id: string; label: string; description?: string; value: string | null }
export interface JunkBet { id: string; icon: string; label: string; hole: number; winner: string | null; stakes: number }
export interface JunkSummaryRow { id: string; name: string; won: number; net: number }
export interface Extras {
  ghostEntries: Transfer[];
  houseGame: Transfer[];
  /** For the house-game share text. */
  houseStandings: { playerName: string; netEarnings: number }[];
  customRules: CustomRule[];
  junk: JunkBet[];
  junkSummary: JunkSummaryRow[];
  notices: { title: string; body: string }[];
}

export function buildExtras(data: RoundData, money: RoundMoney): Extras {
  const { round, players, scores, propBets } = data;
  const ghostIds = new Set(players.filter(p => p.isGhost).map(p => p.id));
  const toTransfer = (s: { fromPlayerName: string; toPlayerName: string; amount: number }): Transfer =>
    ({ from: s.fromPlayerName, to: s.toPlayerName, amount: s.amount });

  const house = round.games?.find(g => g.type === 'house');
  const config = house?.activePrimitives?.length ? buildConfig(house.activePrimitives) : null;

  const notices: Extras['notices'] = [];
  if (config?.settlementConfig.rainShortened) {
    const played = Math.max(0, ...players.map(p => scores.filter(s => s.playerId === p.id).length));
    if (played < (round.holes ?? 18)) {
      notices.push({ title: 'Rain-shortened settlement applied', body: 'Front 9 settled normally · Back 9 and overall not scored' });
    }
  }
  if (config?.settlementConfig.netOut) notices.push({ title: 'Net-out applied', body: 'All debts combined into the fewest payments' });

  const customRules: CustomRule[] = ((house?.activePrimitives ?? []) as ActivePrimitive[]).filter(isCustomPrimitive).map(r => ({
    id: r.id,
    label: r.label ?? r.id.replace('custom_', '').replace(/_/g, ' '),
    description: r.description,
    value: r.value != null ? String(r.value) : null,
  }));

  const won = propBets.filter(b => JUNK_TYPES.has(b.type) && !!b.winnerId);
  const junk: JunkBet[] = won.map(b => ({
    id: b.id, icon: getPropBetIcon(b.type), label: getPropBetLabel(b.type), hole: b.holeNumber,
    winner: players.find(p => p.id === b.winnerId)?.name ?? null, stakes: b.stakes,
  }));
  const summary = new Map<string, JunkSummaryRow>(players.map(p => [p.id, { id: p.id, name: p.name, won: 0, net: 0 }]));
  for (const bet of won) {
    const winner = summary.get(bet.winnerId!);
    if (winner) { winner.won++; winner.net += bet.stakes * (players.length - 1); }
    for (const p of players) {
      if (p.id === bet.winnerId) continue;
      const row = summary.get(p.id);
      if (row) row.net -= bet.stakes;
    }
  }

  return {
    ghostEntries: splitGhostMoney(money.settlements, ghostIds).potEntries.map(toTransfer),
    houseGame: gameSettlements(money, 'houseGame').map(toTransfer),
    houseStandings: (money.results.houseGameResult?.standings ?? []).map(s => ({ playerName: s.playerName, netEarnings: s.netEarnings })),
    customRules,
    junk,
    junkSummary: [...summary.values()].filter(e => e.won > 0 || e.net !== 0),
    notices,
  };
}
