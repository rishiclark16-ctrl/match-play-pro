/** The join RPCs (same as src/hooks/useJoinRound.ts and pages/JoinRound.tsx). Nothing throws. */
import { supabase } from '../../supabase';
import { track } from '../../services/analytics';

export interface Seat { round_id: string; player_id: string; name: string }

export async function lookupRound(code: string): Promise<{ ok: true; roundId: string } | { ok: false; error: string }> {
  try {
    // Not in the generated types (same call as the web's useJoinRound).
    const db = supabase as unknown as { rpc: (fn: string, args: object) => PromiseLike<{ data: unknown; error: unknown }> };
    const { data, error } = await db.rpc('lookup_round_by_join_code', { code });
    if (error) return { ok: false, error: 'Failed to join round' };
    const row = (data as { id: string }[] | null)?.[0];
    if (!row) return { ok: false, error: 'Round not found. Check the code and try again.' };
    track('round_joined', { round_id: row.id });
    return { ok: true, roundId: row.id };
  } catch { return { ok: false, error: "Couldn't reach MATCH. Try again." }; }
}

/** Guests the host added by name. Empty when none, or if the lookup fails (then just watch). */
export async function openSeats(code: string): Promise<Seat[]> {
  try {
    const { data } = await supabase.rpc('list_open_seats', { code });
    return (data as Seat[] | null) ?? [];
  } catch { return []; }
}

export async function claimSeat(code: string, seat: Seat): Promise<string | null> {
  try {
    const { data, error } = await supabase.rpc('claim_guest_seat', { code, seat: seat.player_id });
    if (error || !data) return null;
    const roundId = data as string;
    track('round_seat_claimed', { round_id: roundId });
    return roundId;
  } catch { return null; }
}

/** Records a spectator; a failure still lets them try to watch. */
export async function watchAsSpectator(roundId: string, userId: string): Promise<void> {
  try {
    await supabase.from('round_spectators').upsert({ round_id: roundId, profile_id: userId }, { onConflict: 'round_id,profile_id' });
  } catch { /* still let them watch */ }
}
