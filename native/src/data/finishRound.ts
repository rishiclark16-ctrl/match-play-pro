/**
 * finish_round with the same fallback as web src/lib/finishRound.ts (that file imports
 * @supabase/supabase-js types from the web package, which native can't resolve).
 * Keep the two in step.
 */
export const NOT_SCOREKEEPER_MESSAGE = 'Only the scorekeeper can finish the round';

/** Shown when Finish round is tapped with scores still queued on the phone. */
export const pendingFinishMessage = (n: number) =>
  `${n} ${n === 1 ? 'score' : 'scores'} still saving. Check your signal and try again.`;

interface PgError { code?: string; message?: string }
export interface FinishClient {
  rpc(fn: 'finish_round', args: { p_round_id: string }): PromiseLike<{ error: PgError | null }>;
  from(table: 'rounds'): {
    update(values: { status: 'complete'; updated_at: string }): {
      eq(column: 'id', value: string): { select(columns: 'id'): PromiseLike<{ data: { id: string }[] | null; error: PgError | null }> };
    };
  };
}
export type FinishOutcome = { ok: true } | { ok: false; message: string };

const msg = (e: unknown) => (e && typeof e === 'object' && typeof (e as PgError).message === 'string' ? (e as PgError).message! : String(e));

export async function finishRoundOnServer(client: FinishClient, roundId: string): Promise<FinishOutcome> {
  try {
    const { error } = await client.rpc('finish_round', { p_round_id: roundId });
    if (!error) return { ok: true };
    if (error.code === '42501') return { ok: false, message: NOT_SCOREKEEPER_MESSAGE };
    if (error.code !== 'PGRST202' && error.code !== '42883') return { ok: false, message: msg(error) };
    // Older database without finish_round(): only the creator's UPDATE matches a row.
    const { data, error: upd } = await client.from('rounds')
      .update({ status: 'complete', updated_at: new Date().toISOString() }).eq('id', roundId).select('id');
    if (upd) return { ok: false, message: msg(upd) };
    if (!data || data.length === 0) return { ok: false, message: NOT_SCOREKEEPER_MESSAGE };
    return { ok: true };
  } catch (e) { return { ok: false, message: msg(e) }; }
}
