import { describe, it, expect } from 'bun:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { broadcastWatchParty, notifyFriendsRoundStarted, teedOffNames } from './roundPush';

type Sent = { body: { profileIds: string[]; title: string; body: string; type: string; data: Record<string, unknown> } };

function fake(opts: { friendships?: { user_id: string; friend_id: string }[]; sentBefore?: boolean; recipients?: string[]; pushFails?: boolean } = {}) {
  const sent: Sent['body'][] = [];
  const inserted: unknown[] = [];
  const client = {
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          or: async () => ({ data: opts.friendships ?? [], error: null }),
          maybeSingle: async () => ({ data: opts.sentBefore ? { round_id: 'R' } : null, error: null }),
        }),
      }),
      insert: async (row: unknown) => { inserted.push({ table, row }); return { error: null }; },
    }),
    rpc: async () => ({ data: (opts.recipients ?? []).map(profile_id => ({ profile_id })), error: null }),
    functions: { invoke: async (_: string, a: Sent) => { if (opts.pushFails) throw new Error('down'); sent.push(a.body); return { error: null }; } },
  } as unknown as SupabaseClient;
  return { client, sent, inserted };
}

describe('notifyFriendsRoundStarted', () => {
  const input = { userId: 'me', roundId: 'R', courseName: 'Sonoma', creatorName: 'Sam', playerProfileIds: ['me', 'jack'] };
  it('tells friends who are not playing', async () => {
    const f = fake({ friendships: [{ user_id: 'me', friend_id: 'jack' }, { user_id: 'amy', friend_id: 'me' }] });
    await notifyFriendsRoundStarted(f.client, input);
    expect(f.sent).toHaveLength(1);
    expect(f.sent[0]).toMatchObject({ profileIds: ['amy'], title: 'Sam is on the course ⛳', type: 'friendStartedRound', data: { roundId: 'R' } });
  });
  it('sends nothing without other friends, and never throws', async () => {
    const f = fake({ friendships: [{ user_id: 'me', friend_id: 'jack' }] });
    await notifyFriendsRoundStarted(f.client, input);
    expect(f.sent).toHaveLength(0);
    await notifyFriendsRoundStarted(fake({ friendships: [{ user_id: 'me', friend_id: 'amy' }], pushFails: true }).client, input);
  });
});

describe('broadcastWatchParty', () => {
  it('sends once and records it', async () => {
    const f = fake({ recipients: ['amy'] });
    await broadcastWatchParty(f.client, 'R', 'Sonoma', ['Sam', 'Jack']);
    expect(f.sent[0]).toMatchObject({ profileIds: ['amy'], type: 'watch_party', data: { route: '/watch/R', type: 'watch_party' } });
    expect(f.sent[0].body).toStartWith('Sam & Jack just started at Sonoma');
    expect(f.inserted).toEqual([{ table: 'watch_party_notifications', row: { round_id: 'R', recipient_count: 1 } }]);
  });
  it('does not repeat', async () => {
    const f = fake({ sentBefore: true, recipients: ['amy'] });
    await broadcastWatchParty(f.client, 'R', 'Sonoma', []);
    expect(f.sent).toHaveLength(0);
  });
  it('names big groups', () => {
    expect(teedOffNames(['A', 'B', 'C'])).toBe('A, B & C');
    expect(teedOffNames(['A', 'B', 'C', 'D', 'E'])).toBe('A, B & 3 others');
  });
});
