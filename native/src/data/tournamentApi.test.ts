/** The tournament data helpers native uses (web src/lib/tournament/api on the native client). */
import { describe, expect, it, mock } from 'bun:test';
import * as logger from '../shims/logger';

type Reply = { data?: unknown; error?: { code?: string; message?: string } | null };
const calls: unknown[][] = [];
let replies: Reply[] = [];
let user: { id: string } | null = { id: 'u1' };
const next = async () => ({ data: null, error: null, ...replies.shift() });
const supabase = {
  auth: { getUser: async () => ({ data: { user } }) },
  rpc: (fn: string, args: unknown) => { calls.push(['rpc', fn, args]); return next(); },
  from: (table: string) => ({
    insert: (row: unknown) => { calls.push(['insert', table, row]); return { select: () => ({ single: next }) }; },
    select: (cols: string) => ({ eq: (c: string, v: string) => ({ maybeSingle: () => { calls.push(['select', table, cols, c, v]); return next(); } }) }),
  }),
};
// Same stand-in the app uses (tsconfig paths), for whichever tsconfig bun resolves with.
mock.module('../../../src/integrations/supabase/client', () => ({ supabase }));
mock.module('@/integrations/supabase/client', () => ({ supabase }));
mock.module('../../../src/lib/logger', () => logger);

const api = await import('../../../src/lib/tournament/api');

const start = (...r: Reply[]) => { calls.length = 0; replies = r; user = { id: 'u1' }; };
const row = { id: 't1', name: 'Trip', created_by: 'u1', format: 'net', entry_fee: '20', payouts: ['0.6', '0.4'], join_code: 'ABCDEF', status: 'active' };
const input = { name: ' Trip ', format: 'net' as const, entryFee: 20, payouts: [0.6, 0.4] };

describe('tournament data', () => {
  it('paid places grow with the field and always pay the whole pot', () => {
    expect([1, 4, 5, 8, 9, 16, 17].map(n => api.defaultPayouts(n).length)).toEqual([1, 1, 2, 2, 3, 3, 4]);
    for (const n of [4, 8, 16, 40]) expect(api.defaultPayouts(n).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });

  it('create trims the name and reads numbers back as numbers', async () => {
    start({ data: row });
    const res = await api.createTournament(input);
    expect(res).toMatchObject({ ok: true, value: { entryFee: 20, payouts: [0.6, 0.4], joinCode: 'ABCDEF' } });
    expect(calls[0][2]).toMatchObject({ name: 'Trip', created_by: 'u1', entry_fee: 20 });
  });

  it('create retries a taken join code, three times at most', async () => {
    const taken = { error: { code: '23505' } };
    start(taken, { data: row });
    expect((await api.createTournament(input)).ok).toBe(true);
    expect(calls).toHaveLength(2);
    start(taken, taken, taken);
    expect((await api.createTournament(input)).ok).toBe(false);
    expect(calls).toHaveLength(3);
    start({ error: { code: '500' } });
    expect((await api.createTournament(input)).ok).toBe(false);
    expect(calls).toHaveLength(1);
  });

  it('create needs a signed-in golfer', async () => {
    start();
    user = null;
    expect(await api.createTournament(input)).toEqual({ ok: false, error: 'Sign in first.' });
    expect(calls).toHaveLength(0);
  });

  it('look up by code', async () => {
    start({ data: [{ id: 't1', name: 'Trip' }] });
    expect(await api.lookupTournament('ABCDEF')).toEqual({ ok: true, value: { id: 't1', name: 'Trip' } });
    start({ data: [] });
    expect(await api.lookupTournament('ZZZZZZ')).toEqual({ ok: false, error: 'No tournament with that code.' });
    start({ error: { message: 'x' } });
    expect((await api.lookupTournament('ZZZZZZ') as { error: string }).error).toContain("Couldn't reach MATCH");
  });

  it('adding a round explains each refusal', async () => {
    start({ data: 't1' });
    expect(await api.setRoundTournament('r1', 'ABCDEF')).toEqual({ ok: true, value: 't1' });
    expect(calls[0]).toEqual(['rpc', 'set_round_tournament', { p_round: 'r1', code: 'ABCDEF' }]);
    for (const [message, words] of [['not your round', 'Only the person'], ['tournament not found', 'No tournament'], ['boom', "Couldn't add"]]) {
      start({ error: { message } });
      expect((await api.setRoundTournament('r1', 'X') as { error: string }).error).toContain(words);
    }
  });

  it('the board: throws on an error so the screen keeps the last one; null when not a member', async () => {
    start({ error: { message: 'down' } });
    await expect(api.fetchTournamentBoard('t1')).rejects.toBeTruthy();
    start({ data: null });
    expect(await api.fetchTournamentBoard('t1')).toBeNull();
    start({ data: { tournament: row } });
    expect(await api.fetchTournamentBoard('t1')).toMatchObject({ tournament: { id: 't1' }, rounds: [], players: [], scores: [] });
  });

  it('the tournament of a round', async () => {
    start({ data: { tournament_id: 't1' } });
    expect(await api.fetchRoundTournamentId('r1')).toBe('t1');
    start({ error: { message: 'down' } });
    expect(await api.fetchRoundTournamentId('r1')).toBeNull();
  });
});
