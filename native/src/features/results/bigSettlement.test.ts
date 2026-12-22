import { describe, expect, test } from 'bun:test';
import { bigSettlementPushes, notifyBigSettlementOnce } from './bigSettlement';

const players = [
  { id: 'a', name: 'Sam Carter', profileId: 'pa' },
  { id: 'b', name: 'Jack T', profileId: 'pb' },
  { id: 'c', name: 'Guest' },
  { id: 'g', name: 'Ghost', profileId: 'pg', isGhost: true },
];
const pay = (from: string, to: string, amount: number) =>
  ({ fromPlayerId: from, fromPlayerName: from, toPlayerId: to, toPlayerName: to, amount });

describe('big settlement pushes', () => {
  test('±$20 net, profiled players only, ghost money left off', () => {
    const p = bigSettlementPushes('r1', players, [pay('b', 'a', 20), pay('c', 'a', 5), pay('a', 'g', 50)]);
    expect(p.map(x => `${x.type}:${x.profileIds[0]}`).join()).toBe('youWonBig:pa,youLostBig:pb');
    expect(p[0].body).toContain('$25.00');
    expect(p[1].body).toBe("Jack, you're down $20.00. Venmo now, coward 😬");
    expect(bigSettlementPushes('r1', players, [pay('b', 'a', 19.99)]).length).toBe(0);
  });
  test('sends once per round', async () => {
    const data = new Map<string, string>();
    const storage = { getItem: async (k: string) => data.get(k) ?? null, setItem: async (k: string, v: string) => { data.set(k, v); } };
    let sent = 0;
    const send = () => { sent++; };
    await Promise.all([1, 2].map(() => notifyBigSettlementOnce('r2', players, [pay('b', 'a', 30)], storage, send)));
    await notifyBigSettlementOnce('r2', players, [pay('b', 'a', 30)], storage, send);
    expect(sent).toBe(2);
  });
});
