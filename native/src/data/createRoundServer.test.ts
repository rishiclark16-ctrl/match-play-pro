/** createRound against a fake server: what is written, and the clean-up when a write fails. */
import { describe, expect, it, mock } from 'bun:test';
import type { GameConfig, HoleInfo } from '@/types/golf';

mock.module('expo-crypto', () => ({ randomUUID: () => 'unused' }));
mock.module('../supabase', () => ({
  // Every export of ../supabase: bun shares module mocks across test files on CI.
  SUPABASE_URL: 'https://example.supabase.co', SUPABASE_KEY: 'anon', supabase: {} }));

const { createRound } = await import('./createRound');
const { makeJoinCode } = await import('./createRoundRows');

type Err = { code?: string; message: string };
function fake(opts: { userId?: string | null; errors?: Record<string, Err>; pushThrows?: boolean } = {}) {
  const writes: { table: string; op: string; rows: any }[] = [];
  const pushes: any[] = [];
  const client = {
    auth: { getSession: async () => ({ data: { session: opts.userId === null ? null : { user: { id: opts.userId ?? 'u1' } } } }) },
    from: (table: string) => ({
      insert: async (rows: unknown) => { writes.push({ table, op: 'insert', rows }); return { error: opts.errors?.[table] ?? null }; },
      delete: () => ({ eq: (col: string, v: string) => { writes.push({ table, op: 'delete', rows: { [col]: v } }); return Promise.resolve({ error: null }); } }),
    }),
    functions: { invoke: async (name: string, o: unknown) => { pushes.push([name, o]); if (opts.pushThrows) throw new Error('down'); return {}; } },
  };
  let n = 0;
  return { client: client as any, writes, pushes, uuid: () => `id${++n}` };
}

const holeInfo = Array.from({ length: 9 }, (_, i) => ({ number: i + 1, par: 4, handicap: i + 1 })) as HoleInfo[];
const input = (ghost = false) => ({
  courseId: '', courseName: 'Sonoma', holes: 9 as const, holeInfo, strokePlay: true, matchPlay: true, stakes: 0,
  games: [
    { id: 'g1', type: 'match', stakes: 5, teams: [{ id: 'A', name: 'A', playerIds: ['me', 'b'] }, { id: 'B', name: 'B', playerIds: ['c', 'd'] }] },
    { id: 'g2', type: 'stableford', stakes: 0, modifiedStableford: true },
  ] as unknown as GameConfig[],
  players: [
    { localId: 'me', name: 'Sam' },
    { localId: 'b', name: 'Jack', profileId: 'f2', handicap: 0 },
    { localId: 'c', name: 'Tim' },
    { localId: 'd', name: 'Gil', isGhost: ghost, profileId: ghost ? undefined : 'f4' },
  ],
});

describe('createRound', () => {
  it('writes the round then players with client ids, team ids remapped', async () => {
    const f = fake();
    const res = await createRound(input(), f.client, f.uuid);
    expect(res).toMatchObject({ ok: true, roundId: 'id1' });
    expect(f.writes.map(w => w.table)).toEqual(['rounds', 'players']);
    const round = f.writes[0].rows;
    const players = f.writes[1].rows;
    expect(players.map((p: any) => p.id)).toEqual(['id2', 'id3', 'id4', 'id5']);
    expect(players.every((p: any) => p.round_id === 'id1')).toBe(true);
    expect(round.games[0].teams.map((t: any) => t.playerIds)).toEqual([['id2', 'id3'], ['id4', 'id5']]);
    // Stored like the web: empty values are null, stableford flags come from the games,
    // teams only mirrors a best-ball game.
    expect(round).toMatchObject({
      course_id: null, stakes: null, slope: null, rating: null, handicap_mode: 'auto', status: 'active',
      stableford: true, modified_stableford: true, teams: null, mixed_tees: false, tee_sets: null,
    });
    expect(players[1]).toMatchObject({ handicap: null, manual_strokes: 0, team_id: null, tee_set_id: null });
  });

  it('invites other app users by push; a failed push does not fail the round', async () => {
    const f = fake({ pushThrows: true });
    const res = await createRound(input(), f.client, f.uuid);
    expect(res.ok).toBe(true);
    expect(f.pushes).toHaveLength(1);
    expect(f.pushes[0][0]).toBe('send-push');
    expect(f.pushes[0][1].body).toMatchObject({ profileIds: ['f2', 'f4'], type: 'roundInvites', data: { roundId: 'id1', route: '/round/id1' } });
  });

  it('signed out writes nothing', async () => {
    const f = fake({ userId: null });
    expect(await createRound(input(), f.client, f.uuid)).toMatchObject({ ok: false, isAuthError: true });
    expect(f.writes).toHaveLength(0);
  });

  it('a refused round stops there', async () => {
    const f = fake({ errors: { rounds: { code: '500', message: 'boom' } } });
    expect(await createRound(input(), f.client, f.uuid)).toEqual({ ok: false, error: "Couldn't create the round: boom", isAuthError: false });
    expect(f.writes).toHaveLength(1);
  });

  it('an expired token says so', async () => {
    const f = fake({ errors: { rounds: { message: 'JWT expired' } } });
    expect(await createRound(input(), f.client, f.uuid)).toEqual({ ok: false, error: 'Session expired. Please sign in again.', isAuthError: true });
  });

  it('failed players insert deletes the round and sends no push', async () => {
    const f = fake({ errors: { players: { message: 'bad player' } } });
    expect(await createRound(input(), f.client, f.uuid)).toEqual({ ok: false, error: 'bad player', isAuthError: false });
    expect(f.writes.at(-1)).toEqual({ table: 'rounds', op: 'delete', rows: { id: 'id1' } });
    expect(f.pushes).toHaveLength(0);
  });

  it('ghost scores are written for the ghost; if they fail the round is deleted', async () => {
    const ok = fake();
    await createRound(input(true), ok.client, ok.uuid);
    expect(ok.writes.map(w => w.table)).toEqual(['rounds', 'players', 'scores']);
    expect(ok.writes[2].rows).toHaveLength(9);
    expect(ok.writes[2].rows.every((s: any) => s.player_id === 'id5' && s.strokes === 4)).toBe(true);
    const bad = fake({ errors: { scores: { message: 'no' } } });
    expect((await createRound(input(true), bad.client, bad.uuid)).ok).toBe(false);
    expect(bad.writes.at(-1)).toMatchObject({ table: 'rounds', op: 'delete' });
  });

  it('join codes use the same alphabet as the web generateJoinCode', async () => {
    const { generateJoinCode } = await import('@/types/golf');
    const real = Math.random;
    try {
      for (const r of [0, 0.25, 0.5, 0.999999]) {
        Math.random = () => r;
        expect(makeJoinCode(() => r)).toBe(generateJoinCode());
      }
    } finally { Math.random = real; }
  });
});
