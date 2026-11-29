import { PlayerMoney } from '@/types/betting';
import { computeRoundMoney, type MoneyBreakdown, type RoundMoneyInput } from './roundMoney';

export type { MoneyBreakdown } from './roundMoney';

export interface LiveMoneyState {
  players: PlayerMoney[];
  biggestSwing: {
    playerId: string;
    playerName: string;
    amount: number;
    holeNumber: number;
  } | null;
  breakdown: Map<string, MoneyBreakdown>;
}

/**
 * Live money through `upToHole`: the round's money "if it ended here", from the same
 * calculation settle-up uses (computeRoundMoney). On the last hole it is the final
 * settlement. `previousMoney` (balances a hole earlier) drives the change arrows.
 */
export function calculateLiveMoney(
  input: Omit<RoundMoneyInput, 'throughHole'>,
  upToHole: number,
  previousMoney?: Map<string, number>,
): LiveMoneyState {
  const money = computeRoundMoney({ ...input, throughHole: upToHole });

  const playerMoney: PlayerMoney[] = money.players.map(p => {
    const balance = money.totals.get(p.id) ?? 0;
    const prevBalance = previousMoney?.get(p.id) ?? 0;
    return {
      playerId: p.id,
      playerName: p.name,
      currentBalance: balance,
      previousBalance: prevBalance,
      change: Math.round((balance - prevBalance) * 100) / 100,
    };
  });

  // Biggest swing this hole
  let biggestSwing: LiveMoneyState['biggestSwing'] = null;
  const maxChange = Math.max(0, ...playerMoney.map(p => Math.abs(p.change)));
  if (maxChange > 0) {
    const swingPlayer = playerMoney.find(p => Math.abs(p.change) === maxChange);
    if (swingPlayer) {
      biggestSwing = {
        playerId: swingPlayer.playerId,
        playerName: swingPlayer.playerName,
        amount: swingPlayer.change,
        holeNumber: upToHole,
      };
    }
  }

  return {
    players: playerMoney.sort((a, b) => b.currentBalance - a.currentBalance),
    biggestSwing,
    breakdown: money.breakdown,
  };
}

export function formatMoney(amount: number): string {
  const absAmount = Math.abs(amount);
  if (amount >= 0) {
    return `+$${absAmount.toFixed(2)}`;
  }
  return `-$${absAmount.toFixed(2)}`;
}

export function getMoneyColor(amount: number): string {
  if (amount > 0) return 'text-success';
  if (amount < 0) return 'text-danger';
  return 'text-muted-foreground';
}
