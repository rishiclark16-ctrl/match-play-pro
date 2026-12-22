import { describe, expect, test } from 'bun:test';
import { loadHeadToHead, loadSeason } from './season';

const client = (data: unknown) => ({ rpc: async () => ({ data, error: null }) }) as never;

describe('season', () => {
  test('numbers from strings, best first', async () => {
    const r = await loadSeason(client([
      { friend_profile_id: 'a', friend_name: null, net_amount: '-5', round_count: '1' },
      { friend_profile_id: 'b', friend_name: 'B', net_amount: '12.5', round_count: '2' },
    ]), 'me');
    expect(r.map((x) => `${x.name}:${x.net}:${x.rounds}`).join()).toBe('B:12.5:2,Unknown:-5:1');
  });
  test('head to head, with and without a row', async () => {
    expect((await loadHeadToHead(client([{ wins: 2, losses: 1, net_amount: '7', round_count: 3 }]), 'me', 'a')).wins).toBe(2);
    expect((await loadHeadToHead(client([]), 'me', 'a')).rounds).toBe(0);
  });
});
