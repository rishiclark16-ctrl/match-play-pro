/** Groups (src/hooks/useGroups.ts). Keep in step. Edit and delete: features/groups/manage.ts; the tab: features/groups/ledger.ts. */
import type { SupabaseClient } from '@supabase/supabase-js';

export interface Member { id: string; profileId: string | null; name: string; handicap: number | null }
export interface Group { id: string; name: string; description: string | null; members: Member[] }
export interface NewMember { profileId?: string; guestName?: string; guestHandicap?: number | null }

type MemberRow = { id: string; group_id: string; profile_id: string | null; guest_name: string | null; guest_handicap: number | null };
type ProfileRow = { id: string; full_name: string | null; handicap?: number | null };

/** Groups I own, with their members. `onlyId` narrows to one. Throws on failure. */
export async function loadGroups(client: SupabaseClient, me: string, onlyId?: string): Promise<Group[]> {
  let q = client.from('golf_groups').select('id, name, description').eq('owner_id', me);
  if (onlyId) q = q.eq('id', onlyId);
  const { data, error } = await q.order('created_at', { ascending: false });
  if (error) throw error;
  const groups = (data ?? []) as { id: string; name: string; description: string | null }[];
  if (!groups.length) return [];
  const { data: m, error: mErr } = await client.from('group_members').select('*')
    .in('group_id', groups.map((g) => g.id)).order('order_index', { ascending: true });
  if (mErr) throw mErr;
  const members = (m ?? []) as MemberRow[];
  const ids = [...new Set(members.map((x) => x.profile_id).filter((x): x is string => !!x))];
  let profiles: ProfileRow[] = [];
  if (ids.length) {
    const { data: p, error: pErr } = await client.from('profiles').select('id, full_name, handicap').in('id', ids);
    if (pErr) throw pErr;
    profiles = (p ?? []) as ProfileRow[];
  }
  return groups.map((g) => ({
    ...g,
    members: members.filter((x) => x.group_id === g.id).map((x) => {
      const p = profiles.find((y) => y.id === x.profile_id);
      return { id: x.id, profileId: x.profile_id, name: p?.full_name ?? x.guest_name ?? 'Unknown', handicap: p?.handicap ?? x.guest_handicap };
    }),
  }));
}

export const memberRow = (groupId: string, m: NewMember, i: number) => ({
  group_id: groupId, profile_id: m.profileId ?? null, guest_name: m.guestName ?? null, guest_handicap: m.guestHandicap ?? null, order_index: i,
});

export async function createGroup(client: SupabaseClient, me: string, name: string, members: NewMember[], description: string | null = null): Promise<{ success: boolean; id?: string; error?: string }> {
  const trimmed = name.trim();
  if (!trimmed) return { success: false, error: 'Name your group' };
  const { data, error } = await client.from('golf_groups').insert({ name: trimmed, description, owner_id: me }).select().single();
  if (error || !data) return { success: false, error: "Couldn't create the group. Check your connection and try again." };
  const id = (data as { id: string }).id;
  if (members.length) {
    const { error: mErr } = await client.from('group_members').insert(members.map((m, i) => ({
      ...memberRow(id, m, i),
    })));
    if (mErr) {
      await client.from('golf_groups').delete().eq('id', id); // no half-made groups
      return { success: false, error: "Couldn't add the members. Try again." };
    }
    const invited = members.map((m) => m.profileId).filter((p): p is string => !!p && p !== me);
    if (invited.length) {
      client.functions.invoke('send-push', {
        body: { profileIds: invited, title: "You're in the group ⛳", body: `You were added to "${trimmed}". Lock in the tee times.`, data: { groupId: id, route: '/groups' }, type: 'groupInvite' },
      }).catch(() => undefined);
    }
  }
  return { success: true, id };
}
