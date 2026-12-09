import type { GameConfig } from '@/types/golf';

/**
 * Writes a round's games (`rounds.games`) on the server, e.g. the wolf's pick.
 *
 * Scorekeepers (the creator, or a player the creator promoted) enter the scores and the
 * wolf's picks. The `rounds` UPDATE policy only lets the creator write, so this goes
 * through the SECURITY DEFINER `set_round_games(round_id, games)` function (migration
 * 20261128000100_set_round_games_scorekeepers), which checks `is_scorekeeper` and
 * changes only `games` and `updated_at`.
 *
 * Until that migration is applied the function doesn't exist, so we fall back to a
 * plain UPDATE and ask for the updated row back. RLS never errors on a filtered UPDATE:
 * it changes zero rows and returns 200, so a promoted scorekeeper's write used to vanish
 * silently. Zero rows now means "not allowed".
 */
export type SaveGamesOutcome =
  | { ok: true }
  | { ok: false; reason: 'not_scorekeeper' | 'error'; message: string; error?: unknown };

export const NOT_SCOREKEEPER_GAMES_MESSAGE = 'Only the scorekeeper can change the games';

interface PgError { code?: string; message?: string }

/** The slice of the Supabase client this needs (`set_round_games` isn't in the generated types yet). */
export interface SaveGamesClient {
  rpc(fn: 'set_round_games', args: { p_round_id: string; p_games: unknown }): PromiseLike<{ error: PgError | null }>;
  from(table: 'rounds'): {
    update(values: { games: unknown; updated_at: string }): {
      eq(column: 'id', value: string): {
        select(columns: 'id'): PromiseLike<{ data: { id: string }[] | null; error: PgError | null }>;
      };
    };
  };
}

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

export async function saveRoundGames(
  client: SaveGamesClient,
  roundId: string,
  games: GameConfig[],
): Promise<SaveGamesOutcome> {
  try {
    const { error } = await client.rpc('set_round_games', { p_round_id: roundId, p_games: games });

    if (!error) return { ok: true };
    if (isPermissionDenied(error)) {
      return { ok: false, reason: 'not_scorekeeper', message: NOT_SCOREKEEPER_GAMES_MESSAGE };
    }
    if (!isMissingFunction(error)) {
      return { ok: false, reason: 'error', message: errorMessage(error), error };
    }

    // Older database without set_round_games(): only the creator can write the row.
    const { data: rows, error: updateError } = await client
      .from('rounds')
      .update({ games, updated_at: new Date().toISOString() })
      .eq('id', roundId)
      .select('id');

    if (updateError) {
      return { ok: false, reason: 'error', message: errorMessage(updateError), error: updateError };
    }
    if (!rows || rows.length === 0) {
      return { ok: false, reason: 'not_scorekeeper', message: NOT_SCOREKEEPER_GAMES_MESSAGE };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: 'error', message: errorMessage(err), error: err };
  }
}
