import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

/**
 * Marks a round complete on the server.
 *
 * Scorekeepers (the creator, or a player the creator promoted) may finish a round.
 * The `rounds` UPDATE policy only lets the creator write, so this goes through the
 * SECURITY DEFINER `finish_round(round_id)` function (migration
 * 20261128000000_finish_round_scorekeepers), which checks `is_scorekeeper`.
 *
 * Until that migration is applied the function doesn't exist, so we fall back to a
 * plain UPDATE and ask for the updated row back. RLS never errors on a filtered
 * UPDATE: it changes zero rows and returns 200, which is why "Finish round" used to
 * do nothing, silently, for everyone but the creator. Zero rows now means "not allowed".
 */
export type FinishRoundOutcome =
  | { ok: true }
  | { ok: false; reason: 'not_scorekeeper' | 'error'; message: string; error?: unknown };

export const NOT_SCOREKEEPER_MESSAGE = 'Only the scorekeeper can finish the round';

interface PgError { code?: string; message?: string }

/** PostgREST: function not in the schema cache; Postgres: undefined function. */
function isMissingFunction(error: PgError): boolean {
  return error.code === 'PGRST202' || error.code === '42883';
}

function isPermissionDenied(error: PgError): boolean {
  return error.code === '42501';
}

function errorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error && typeof (error as PgError).message === 'string') {
    return (error as PgError).message as string;
  }
  return String(error);
}

type Client = Pick<SupabaseClient<Database>, 'rpc' | 'from'>;

export async function finishRoundOnServer(client: Client, roundId: string): Promise<FinishRoundOutcome> {
  try {
    const { error } = await client.rpc('finish_round', { p_round_id: roundId });

    if (!error) return { ok: true };
    if (isPermissionDenied(error)) {
      return { ok: false, reason: 'not_scorekeeper', message: NOT_SCOREKEEPER_MESSAGE };
    }
    if (!isMissingFunction(error)) {
      return { ok: false, reason: 'error', message: errorMessage(error), error };
    }

    // Older database without finish_round(): only the creator can write the row.
    const { data: rows, error: updateError } = await client
      .from('rounds')
      .update({ status: 'complete', updated_at: new Date().toISOString() })
      .eq('id', roundId)
      .select('id');

    if (updateError) {
      return { ok: false, reason: 'error', message: errorMessage(updateError), error: updateError };
    }
    if (!rows || rows.length === 0) {
      return { ok: false, reason: 'not_scorekeeper', message: NOT_SCOREKEEPER_MESSAGE };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: 'error', message: errorMessage(err), error: err };
  }
}
