/** Edit and delete a group, port of updateGroup / updateMembers / deleteGroup in src/hooks/useGroups.ts (keep in step). Never throws. */
import type { SupabaseClient } from '@supabase/supabase-js';
import { memberRow, type NewMember } from '../social/groups';

export type Result = { success: boolean; error?: string };

type Row = { group_id: string; profile_id: string | null; guest_name: string | null; guest_handicap: number | null; order_index: number };

function invite(client: SupabaseClient, ids: string[], groupId: string, name: string) {
  client.functions.invoke('send-push', {
    body: { profileIds: ids, title: "You're in the group ⛳", body: `You were added to "${name}". Lock in the tee times.`, data: { groupId, route: '/groups' }, type: 'groupInvite' },
  }).catch(() => undefined);
}

export async function updateGroup(
  client: SupabaseClient, me: string, groupId: string,
  changes: { name: string; description: string | null; members: NewMember[] },
): Promise<Result> {
  const name = changes.name.trim();
  if (!name) return { success: false, error: 'Name your group' };
  const failed: Result = { success: false, error: "Couldn't save the group. Check your connection and try again." };
  try {
    const { error } = await client.from('golf_groups')
      .update({ name, description: changes.description, updated_at: new Date().toISOString() }).eq('id', groupId);
    if (error) return failed;
    // Snapshot, to notify only new people and to put the list back if the insert fails.
    const { data, error: readError } = await client.from('group_members')
      .select('group_id, profile_id, guest_name, guest_handicap, order_index').eq('group_id', groupId);
    if (readError) return failed;
    const before = (data ?? []) as Row[];
    const { error: deleteError } = await client.from('group_members').delete().eq('group_id', groupId);
    if (deleteError) return failed;
    if (changes.members.length) {
      const { error: insertError } = await client.from('group_members').insert(changes.members.map((m, i) => memberRow(groupId, m, i)));
      if (insertError) {
        if (before.length) await client.from('group_members').insert(before);
        return failed;
      }
    }
    const known = new Set(before.map((r) => r.profile_id));
    const added = changes.members.map((m) => m.profileId).filter((p): p is string => !!p && p !== me && !known.has(p));
    if (added.length) invite(client, added, groupId, name);
    return { success: true };
  } catch {
    return failed;
  }
}

export async function deleteGroup(client: SupabaseClient, groupId: string): Promise<Result> {
  const { error } = await client.from('golf_groups').delete().eq('id', groupId);
  return error ? { success: false, error: "Couldn't delete the group. Try again." } : { success: true };
}
