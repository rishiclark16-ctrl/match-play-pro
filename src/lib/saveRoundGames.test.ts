import { describe, it, expect, vi } from 'vitest';
import { saveRoundGames, NOT_SCOREKEEPER_GAMES_MESSAGE, type SaveGamesClient } from './saveRoundGames';
import type { GameConfig } from '@/types/golf';

const games: GameConfig[] = [{ id: 'w', type: 'wolf', stakes: 2, wolfPicks: [{ holeNumber: 1, wolfId: 'a', partnerId: null, isBlindWolf: false }] }];

function client(opts: {
  rpcError?: { code?: string; message?: string } | null;
  rows?: { id: string }[] | null;
  updateError?: { code?: string; message?: string } | null;
  throws?: boolean;
}) {
  const select = vi.fn(async () => ({ data: opts.rows ?? null, error: opts.updateError ?? null }));
  const eq = vi.fn(() => ({ select }));
  const update = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ update }));
  const rpc = vi.fn(async () => {
    if (opts.throws) throw new Error('network down');
    return { error: opts.rpcError ?? null };
  });
  return { c: { rpc, from } as unknown as SaveGamesClient, rpc, from, update, eq, select };
}

describe('saveRoundGames', () => {
  it('writes through set_round_games', async () => {
    const { c, rpc, from } = client({});
    expect(await saveRoundGames(c, 'r1', games)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith('set_round_games', { p_round_id: 'r1', p_games: games });
    expect(from).not.toHaveBeenCalled();
  });

  it('a player who is not a scorekeeper is refused by the function', async () => {
    const { c } = client({ rpcError: { code: '42501', message: 'Only the scorekeeper can change the games' } });
    expect(await saveRoundGames(c, 'r1', games)).toEqual({ ok: false, reason: 'not_scorekeeper', message: NOT_SCOREKEEPER_GAMES_MESSAGE });
  });

  it('other function errors are reported as errors', async () => {
    const { c, from } = client({ rpcError: { code: '22023', message: 'games must be a list' } });
    expect(await saveRoundGames(c, 'r1', games)).toMatchObject({ ok: false, reason: 'error', message: 'games must be a list' });
    expect(from).not.toHaveBeenCalled();
  });

  for (const code of ['PGRST202', '42883']) {
    it(`falls back to a plain update when the function is missing (${code})`, async () => {
      const { c, update, eq, select } = client({ rpcError: { code }, rows: [{ id: 'r1' }] });
      expect(await saveRoundGames(c, 'r1', games)).toEqual({ ok: true });
      expect(update).toHaveBeenCalledWith(expect.objectContaining({ games }));
      expect(eq).toHaveBeenCalledWith('id', 'r1');
      expect(select).toHaveBeenCalledWith('id');
    });
  }

  it('fallback: zero rows updated (RLS filtered the row) is "not allowed", not success', async () => {
    const { c } = client({ rpcError: { code: 'PGRST202' }, rows: [] });
    expect(await saveRoundGames(c, 'r1', games)).toEqual({ ok: false, reason: 'not_scorekeeper', message: NOT_SCOREKEEPER_GAMES_MESSAGE });
  });

  it('fallback: an update error is reported', async () => {
    const { c } = client({ rpcError: { code: 'PGRST202' }, updateError: { message: 'boom' } });
    expect(await saveRoundGames(c, 'r1', games)).toMatchObject({ ok: false, reason: 'error', message: 'boom' });
  });

  it('a network failure is an error, not a throw', async () => {
    const { c } = client({ throws: true });
    expect(await saveRoundGames(c, 'r1', games)).toMatchObject({ ok: false, reason: 'error', message: 'network down' });
  });
});
