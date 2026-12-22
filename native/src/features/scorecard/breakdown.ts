/** Money by game (web BettingBreakdownSheet "by game" view). Games where nobody has money are left out. */
import type { LiveMoney } from './model';

export interface GameMoney { game: string; rows: { id: string; name: string; amount: number }[] }

export function moneyByGame(money: LiveMoney): GameMoney[] {
  const games: string[] = [];
  for (const p of money.players) for (const l of p.lines) if (!games.includes(l.game)) games.push(l.game);
  return games.map(game => ({
    game,
    rows: money.players.map(p => ({ id: p.id, name: p.name, amount: p.lines.find(l => l.game === game)?.amount ?? 0 })),
  })).filter(g => g.rows.some(r => Math.abs(r.amount) > 0.004));
}
