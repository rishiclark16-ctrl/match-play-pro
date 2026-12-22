/** Groups (src/hooks/useGroups.ts) and the read-only ledger (useGroupLedger.ts). Keep in step. */
import type { SupabaseClient } from '@supabase/supabase-js';

export interface Member { id: string; profileId: string | null; name: string; handicap: number | null }
export interface Group { id: string; name: string; members: Member[] }
export interface NewMember { profileId?: string; guestName?: string }

type MemberRow = { id: string; group_id: string; profile_id: string | null; guest_name: string | null; guest_handicap: number | null };
type ProfileRow = { id: string; full_name: string | null; handicap?: number | null };

/** Groups I own, with their members. `onlyId` narrows to one. Throws on failure. */
export async function loadGroups(client: SupabaseClient, me: string, onlyId?: string): Promise<Group[]> {
  let q = client.from('golf_groups').select('id, name').eq('owner_id', me);
  if (onlyId) q = q.eq('id', onlyId);
  const { data, error } = await q.order('created_at', { ascending: false });
  if (error) throw error;
  const groups = (data ?? []) as { id: string; name: string }[];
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

export async function createGroup(client: SupabaseClient, me: string, name: string, members: NewMember[]): Promise<{ success: boolean; id?: string; error?: string }> {
  const trimmed = name.trim();
  if (!trimmed) return { success: false, error: 'Name your group' };
  const { data, error } = await client.from('golf_groups').insert({ name: trimmed, description: null, owner_id: me }).select().single();
  if (error || !data) return { success: false, error: "Couldn't create the group. Check your connection and try again." };
  const id = (data as { id: string }).id;
  if (members.length) {
    const { error: mErr } = await client.from('group_members').insert(members.map((m, i) => ({
      group_id: id, profile_id: m.profileId ?? null, guest_name: m.guestName ?? null, guest_handicap: null, order_index: i,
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

export interface LedgerEntry { roundId: string; profileId: string; amount: number; courseName: string | null; date: string }
export interface Payment { from: string; to: string; amount: number; date: string }
export interface Balance { profileId: string; name: string; net: number; rounds: number }
export interface RoundLine { roundId: string; courseName: string; date: string; lines: { name: string; amount: number }[] }

/** Won minus lost, plus what was paid and received when settling up; best first. */
export function balancesOf(entries: LedgerEntry[], payments: Payment[], names: Record<string, string>): Balance[] {
  const map = new Map<string, Balance>();
  const get = (id: string) => {
    let b = map.get(id);
    if (!b) map.set(id, (b = { profileId: id, name: names[id] ?? 'Unknown', net: 0, rounds: 0 }));
    return b;
  };
  for (const e of entries) { const b = get(e.profileId); b.net += e.amount; b.rounds += 1; }
  // Same signs as the web ledger: the payer goes down, the receiver up.
  for (const p of payments) { get(p.from).net -= p.amount; get(p.to).net += p.amount; }
  return [...map.values()].map((b) => ({ ...b, net: Math.round(b.net * 100) / 100 })).sort((a, b) => b.net - a.net);
}

export function roundHistory(entries: LedgerEntry[], names: Record<string, string>): RoundLine[] {
  const map = new Map<string, RoundLine>();
  for (const e of entries) {
    let r = map.get(e.roundId);
    if (!r) map.set(e.roundId, (r = { roundId: e.roundId, courseName: e.courseName ?? 'Round', date: e.date, lines: [] }));
    r.lines.push({ name: names[e.profileId] ?? 'Unknown', amount: e.amount });
  }
  return [...map.values()].sort((a, b) => b.date.localeCompare(a.date))
    .map((r) => ({ ...r, lines: r.lines.sort((a, b) => b.amount - a.amount) }));
}

export async function loadLedger(client: SupabaseClient, groupId: string): Promise<{ balances: Balance[]; history: RoundLine[] }> {
  const [e, s] = await Promise.all([
    client.from('group_ledger_entries').select('round_id, profile_id, amount, created_at, rounds(course_name, created_at)').eq('group_id', groupId),
    client.from('group_settlements').select('from_profile_id, to_profile_id, amount, settled_at').eq('group_id', groupId),
  ]);
  if (e.error) throw e.error;
  if (s.error) throw s.error;
  type E = { round_id: string; profile_id: string; amount: number; created_at: string; rounds: { course_name?: string; created_at?: string } | null };
  type S = { from_profile_id: string; to_profile_id: string; amount: number; settled_at: string };
  const entries: LedgerEntry[] = ((e.data ?? []) as unknown as E[]).map((x) => ({
    roundId: x.round_id, profileId: x.profile_id, amount: Number(x.amount),
    courseName: x.rounds?.course_name ?? null, date: x.rounds?.created_at ?? x.created_at,
  }));
  const payments: Payment[] = ((s.data ?? []) as S[]).map((x) => ({ from: x.from_profile_id, to: x.to_profile_id, amount: Number(x.amount), date: x.settled_at }));
  const ids = [...new Set([...entries.map((x) => x.profileId), ...payments.flatMap((p) => [p.from, p.to])])];
  const names: Record<string, string> = {};
  if (ids.length) {
    const { data } = await client.from('profiles').select('id, full_name').in('id', ids);
    for (const p of (data ?? []) as ProfileRow[]) names[p.id] = p.full_name ?? 'Unknown';
  }
  return { balances: balancesOf(entries, payments, names), history: roundHistory(entries, names) };
}
