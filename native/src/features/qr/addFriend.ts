/** Send a friend request from a code (scan or link), with the web's free-tier friend limit. */
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchRelationRows, sendRequestByCode, type Result } from '../social/friends';

export async function addFriendByCode(client: SupabaseClient, me: string, code: string, maxFriends: number): Promise<Result & { atLimit?: boolean }> {
  try {
    if (Number.isFinite(maxFriends)) {
      const rows = await fetchRelationRows(client, me);
      if (rows.filter(r => r.status === 'accepted').length >= maxFriends) return { success: false, atLimit: true };
    }
    return await sendRequestByCode(client, me, code);
  } catch {
    return { success: false, error: 'Failed to send request' };
  }
}
