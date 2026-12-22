/** The Supabase side of the score queue: send one entry, and the replay options. */
import { supabase } from '../supabase';
import { logger } from '@/lib/logger';
import { trackHoleScored } from '../services/analytics';
import type { QueuedScore } from './scoreQueue';
import type { FlushDeps } from './queueFlusher';

export async function sendQueuedScore(e: QueuedScore): Promise<void> {
  const q = e.strokes == null
    ? supabase.from('scores').delete().eq('round_id', e.roundId).eq('player_id', e.playerId).eq('hole_number', e.holeNumber)
    : supabase.from('scores').upsert({
        round_id: e.roundId, player_id: e.playerId, hole_number: e.holeNumber, strokes: e.strokes,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'player_id,hole_number' });
  const { error } = await q;
  if (error) throw error;
  if (e.strokes != null) trackHoleScored(e.roundId, e.holeNumber);
}

export const scoreFlushDeps: FlushDeps = {
  send: sendQueuedScore,
  hasUser: async () => !!(await supabase.auth.getSession()).data.session?.user,
  onDrop: (e, err) => logger.error('Dropped a queued score the server refused', err, {
    data: { roundId: e.roundId, hole: e.holeNumber, code: (err as { code?: string })?.code },
  }),
};
