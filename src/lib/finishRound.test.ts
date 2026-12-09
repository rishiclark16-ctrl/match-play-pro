import { describe, it, expect, vi } from 'vitest';
import { finishRoundOnServer, NOT_SCOREKEEPER_MESSAGE } from './finishRound';

type Err = { code?: string; message: string } | null;

/** A stand-in for the supabase client: rpc('finish_round') and the UPDATE fallback. */
function fakeClient({ rpcError = null as Err, rows = [{ id: 'r1' }] as { id: string }[] | null, updateError = null as Err, rpcThrows = false } = {}) {
  const select = vi.fn().mockResolvedValue({ data: rows, error: updateError });
  const eq = vi.fn(() => ({ select }));
  const update = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ update }));
  const rpc = vi.fn(async () => {
    if (rpcThrows) throw new TypeError('Failed to fetch');
    return { data: rpcError ? null : true, error: rpcError };
  });
  return { client: { rpc, from } as unknown as Parameters<typeof finishRoundOnServer>[0], rpc, from, update, eq, select };
}

describe('finishRoundOnServer', () => {
  it('finishes through finish_round(), which lets any scorekeeper finish', async () => {
    const f = fakeClient();
    expect(await finishRoundOnServer(f.client, 'r1')).toEqual({ ok: true });
    expect(f.rpc).toHaveBeenCalledWith('finish_round', { p_round_id: 'r1' });
    expect(f.from).not.toHaveBeenCalled();
  });

  it('says "only the scorekeeper" when the database refuses (42501)', async () => {
    const f = fakeClient({ rpcError: { code: '42501', message: 'Only the scorekeeper can finish the round' } });
    expect(await finishRoundOnServer(f.client, 'r1')).toEqual({
      ok: false, reason: 'not_scorekeeper', message: NOT_SCOREKEEPER_MESSAGE,
    });
    expect(f.from).not.toHaveBeenCalled();
  });

  it('reports other server errors as errors', async () => {
    const f = fakeClient({ rpcError: { code: '57014', message: 'canceling statement due to statement timeout' } });
    const out = await finishRoundOnServer(f.client, 'r1');
    expect(out).toMatchObject({ ok: false, reason: 'error', message: 'canceling statement due to statement timeout' });
  });

  it('reports a lost connection as an error, without throwing', async () => {
    const f = fakeClient({ rpcThrows: true });
    expect(await finishRoundOnServer(f.client, 'r1')).toMatchObject({ ok: false, reason: 'error', message: 'Failed to fetch' });
  });

  describe('before the finish_round migration is applied', () => {
    const missing = { code: 'PGRST202', message: 'Could not find the function public.finish_round(p_round_id)' };

    it('falls back to the UPDATE and asks for the row back', async () => {
      const f = fakeClient({ rpcError: missing });
      expect(await finishRoundOnServer(f.client, 'r1')).toEqual({ ok: true });
      expect(f.from).toHaveBeenCalledWith('rounds');
      expect(f.update).toHaveBeenCalledWith(expect.objectContaining({ status: 'complete' }));
      expect(f.eq).toHaveBeenCalledWith('id', 'r1');
      expect(f.select).toHaveBeenCalledWith('id');
    });

    it('treats zero updated rows (RLS filtered the row out) as "not the scorekeeper", not success', async () => {
      const f = fakeClient({ rpcError: missing, rows: [] });
      expect(await finishRoundOnServer(f.client, 'r1')).toEqual({
        ok: false, reason: 'not_scorekeeper', message: NOT_SCOREKEEPER_MESSAGE,
      });
    });

    it('also recognises the Postgres "undefined function" code', async () => {
      const f = fakeClient({ rpcError: { code: '42883', message: 'function does not exist' } });
      expect(await finishRoundOnServer(f.client, 'r1')).toEqual({ ok: true });
    });

    it('reports an UPDATE error', async () => {
      const f = fakeClient({ rpcError: missing, updateError: { message: 'network down' } });
      expect(await finishRoundOnServer(f.client, 'r1')).toMatchObject({ ok: false, reason: 'error', message: 'network down' });
    });
  });
});
