import type { NassauPair } from '@/lib/games/pairs';
import type { Player } from '@/types/golf';

/** One line for each of a pair's bets: "Front 9 · Sam 2 up". */
export function nassauLines(pair: NassauPair, players: Pick<Player, 'id' | 'name'>[]): { label: string; text: string }[] {
  const first = (id: string) => (players.find(p => p.id === id)?.name ?? '').split(' ')[0];
  return pair.bets
    .filter(b => b.holesPlayed > 0 || !b.pressedBy)
    .map(b => ({
      label: b.label,
      text: b.leaderId ? `${first(b.leaderId)} ${b.decided ? 'wins' : `${b.margin} up`}` : b.decided ? 'Halved' : b.holesPlayed ? 'All square' : 'Not started',
    }));
}
