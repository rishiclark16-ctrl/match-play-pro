/**
 * "Play it again": the finished round said back as a sentence for /play, the web's
 * "same as last time" (useLastRoundText in src/pages/QuickRound.tsx).
 */
import { describeRound } from '@/lib/roundPlan/describeRound';
import type { RoundData } from '../../data/contracts';

export function rematchText(data: RoundData, userId: string | null): string | null {
  const meSeat = data.players.find(p => p.profileId && p.profileId === userId)
    ?? data.players.find(p => p.profileId && p.profileId === data.round.createdBy);
  const others = data.players
    .filter(p => !p.isGhost && p.id !== meSeat?.id)
    .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0))
    .map(p => p.name);
  return describeRound({ courseName: data.round.courseName, games: data.round.games ?? [], otherPlayers: others });
}
