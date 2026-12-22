/**
 * "Payday" / "Tab's due" pushes. Port of src/hooks/useBigSettlementNotifier.ts (keep
 * the copy and the ±$20 line in step). Pure: storage and sending are injected.
 */
import type { PushPayload } from '../scorecard/notifications';
import { splitGhostMoney, type NetSettlement } from './engineBits';

export const BIG_SETTLEMENT = 20;
const KEY = (roundId: string) => `match-big-settlement:${roundId}`;

interface Player { id: string; name: string; profileId?: string | null; isGhost?: boolean }

export function bigSettlementPushes(roundId: string, players: Player[], settlements: NetSettlement[], threshold = BIG_SETTLEMENT): PushPayload[] {
  const ghosts = new Set(players.filter(p => p.isGhost).map(p => p.id));
  const net = new Map<string, number>();
  for (const s of splitGhostMoney(settlements, ghosts).realSettlements) {
    net.set(s.toPlayerId, (net.get(s.toPlayerId) ?? 0) + s.amount);
    net.set(s.fromPlayerId, (net.get(s.fromPlayerId) ?? 0) - s.amount);
  }
  const data = { roundId, route: `/round/${roundId}/complete` };
  return players.flatMap((p): PushPayload[] => {
    const n = net.get(p.id) ?? 0;
    if (!p.profileId || ghosts.has(p.id) || Math.abs(n) < threshold) return [];
    const amount = Math.abs(n).toFixed(2);
    return n > 0
      ? [{ profileIds: [p.profileId], title: 'Payday ⛳', body: `You're up $${amount} this round. Collect before they conveniently forget 💸`, data, type: 'youWonBig' }]
      : [{ profileIds: [p.profileId], title: "Tab's due ⛳", body: `${(p.name || 'Player').split(' ')[0]}, you're down $${amount}. Venmo now, coward 😬`, data, type: 'youLostBig' }];
  });
}

const inFlight = new Set<string>();

/** Once per round on this phone, however often the results are opened. */
export async function notifyBigSettlementOnce(
  roundId: string, players: Player[], settlements: NetSettlement[],
  storage: { getItem(k: string): Promise<string | null>; setItem(k: string, v: string): Promise<unknown> },
  send: (p: PushPayload, roundId: string) => void,
): Promise<void> {
  if (!settlements.length || inFlight.has(roundId)) return;
  inFlight.add(roundId);
  try {
    if (await storage.getItem(KEY(roundId))) return;
    await storage.setItem(KEY(roundId), '1');
    for (const p of bigSettlementPushes(roundId, players, settlements)) send(p, roundId);
  } catch {
    // Storage unavailable: better no push than one on every visit.
  } finally {
    inFlight.delete(roundId);
  }
}
