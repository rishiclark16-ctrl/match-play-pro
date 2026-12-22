/** finish_round and its fallback, compared case by case with web src/lib/finishRound.ts. */
import { describe, expect, it } from 'bun:test';
import { finishRoundOnServer as web } from '../../../src/lib/finishRound';
import { finishRoundOnServer as native, NOT_SCOREKEEPER_MESSAGE } from './finishRound';

type Err = { code?: string; message?: string } | null;
interface Case { rpc?: Err; rows?: { id: string }[] | null; update?: Err; throws?: boolean }

function fake(c: Case) {
  const calls: unknown[] = [];
  const client = {
    rpc: async (fn: string, args: unknown) => {
      if (c.throws) throw new Error('offline');
      calls.push(['rpc', fn, args]);
      return { error: c.rpc ?? null };
    },
    from: (table: string) => ({
      update: (values: { status: string }) => ({
        eq: (col: string, id: string) => ({
          select: async (cols: string) => {
            calls.push(['update', table, values.status, col, id, cols]);
            return { data: c.rows ?? null, error: c.update ?? null };
          },
        }),
      }),
    }),
  };
  return { client: client as any, calls };
}

const cases: Record<string, Case> = {
  'rpc ok': {},
  'not a scorekeeper': { rpc: { code: '42501' } },
  'other rpc error': { rpc: { code: '500', message: 'boom' } },
  'missing function (PostgREST), creator': { rpc: { code: 'PGRST202' }, rows: [{ id: 'r' }] },
  'missing function (Postgres), not creator': { rpc: { code: '42883' }, rows: [] },
  'fallback returns no data': { rpc: { code: 'PGRST202' }, rows: null },
  'fallback update fails': { rpc: { code: 'PGRST202' }, update: { message: 'denied' } },
  'request throws': { throws: true },
};

describe('finishRoundOnServer matches web', () => {
  for (const [name, c] of Object.entries(cases)) {
    it(name, async () => {
      const a = fake(c);
      const b = fake(c);
      const n = await native(a.client, 'r');
      const w = await web(b.client, 'r');
      expect(n).toEqual(w.ok ? { ok: true } : { ok: false, message: w.message });
      expect(a.calls).toEqual(b.calls);
    });
  }
  it('zero rows on the fallback means not allowed', async () => {
    expect(await native(fake({ rpc: { code: '42883' }, rows: [] }).client, 'r')).toEqual({ ok: false, message: NOT_SCOREKEEPER_MESSAGE });
  });
});
