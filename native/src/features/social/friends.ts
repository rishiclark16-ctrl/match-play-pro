/**
 * Friends, native port of src/hooks/useFriends.ts (keep in step). Client passed in; never throws.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { friendRequestRateLimiter, searchRateLimiter, formatResetTime } from '@/lib/rateLimiter';
import { capture } from '@/lib/posthog';
import { blockedIdsFor, loadBlockedUsers } from '../../data/moderation';

/** Same as normalizePhone in @/lib/validation (which needs zod, not installed in native/). Matches the DB trigger. */
export const normalizePhone = (input: string | null | undefined): string => (input ?? '').replace(/\D/g, '');

export interface Person {
  id: string; fullName: string | null; handicap: number | null; avatarUrl: string | null;
}
export interface Friend extends Person { friendshipId: string }
export interface FriendRequest extends Person { friendshipId: string }
export interface FriendsData { friends: Friend[]; requests: FriendRequest[]; sentTo: string[] }
export type Result = { success: boolean; error?: string };

export interface FriendshipRow { id: string; user_id: string; friend_id: string; status: string }
export type Relation = 'self' | 'friends' | 'pending_sent' | 'pending_received' | 'none';

/** How `them` stands to `me`, from my friendship rows. */
export function relationWith(rows: FriendshipRow[], me: string, them: string): { status: Relation; friendshipId: string | null } {
  if (me === them) return { status: 'self', friendshipId: null };
  const row = rows.find((r) => (r.user_id === me && r.friend_id === them) || (r.user_id === them && r.friend_id === me));
  if (!row) return { status: 'none', friendshipId: null };
  if (row.status === 'accepted') return { status: 'friends', friendshipId: row.id };
  if (row.status === 'pending') return { status: row.user_id === me ? 'pending_sent' : 'pending_received', friendshipId: row.id };
  return { status: 'none', friendshipId: row.id };
}

type ProfileRow = { id: string; full_name: string | null; handicap: number | null; avatar_url: string | null };
const person = (p: ProfileRow): Person => ({ id: p.id, fullName: p.full_name, handicap: p.handicap, avatarUrl: p.avatar_url });
const PROFILE = 'id, full_name, handicap, avatar_url';

export async function fetchRelationRows(client: SupabaseClient, me: string): Promise<FriendshipRow[]> {
  const { data, error } = await client.from('friendships').select('id, user_id, friend_id, status')
    .or(`user_id.eq.${me},friend_id.eq.${me}`);
  if (error) throw error;
  return (data ?? []) as FriendshipRow[];
}

/** Friends, incoming requests and who I've asked. Blocked people never appear. Throws on failure. */
export async function loadFriends(client: SupabaseClient, me: string): Promise<FriendsData> {
  const [rows] = await Promise.all([fetchRelationRows(client, me), loadBlockedUsers(client, me)]);
  const blocked = blockedIdsFor(me);
  const other = (r: FriendshipRow) => (r.user_id === me ? r.friend_id : r.user_id);
  const accepted = rows.filter((r) => r.status === 'accepted' && !blocked.has(other(r)));
  const incoming = rows.filter((r) => r.status === 'pending' && r.friend_id === me && !blocked.has(r.user_id));
  const sentTo = rows.filter((r) => r.status === 'pending' && r.user_id === me).map((r) => r.friend_id);
  const ids = [...new Set([...accepted, ...incoming].map(other))];
  let profiles: ProfileRow[] = [];
  if (ids.length) {
    const { data, error } = await client.from('profiles').select(PROFILE).in('id', ids);
    if (error) throw error;
    profiles = (data ?? []) as ProfileRow[];
  }
  const join = (list: FriendshipRow[]) => list.flatMap((r) => {
    const p = profiles.find((x) => x.id === other(r));
    return p ? [{ ...person(p), friendshipId: r.id }] : [];
  });
  return { friends: join(accepted), requests: join(incoming), sentTo };
}

function push(client: SupabaseClient, to: string, title: string, body: string, data: Record<string, unknown>, type: string) {
  // Push is never critical.
  client.functions.invoke('send-push', { body: { profileIds: [to], title, body, data, type } }).catch(() => undefined);
}
async function myName(client: SupabaseClient, me: string): Promise<string> {
  const { data } = await client.from('profiles').select('full_name').eq('id', me).maybeSingle();
  return (data as { full_name?: string | null } | null)?.full_name || 'Someone';
}

function limited(me: string): Result | null {
  const r = friendRequestRateLimiter.checkAndRecord(me);
  return r.allowed ? null : { success: false, error: `Too many friend requests. Please wait ${formatResetTime(r.resetInMs)} and try again.` };
}

/** Sends a request to a known profile. */
export async function sendRequest(client: SupabaseClient, me: string, profileId: string): Promise<Result> {
  if (profileId === me) return { success: false, error: "You can't add yourself" };
  try {
    const { status } = relationWith(await fetchRelationRows(client, me), me, profileId);
    if (status === 'friends') return { success: false, error: 'Already friends' };
    if (status === 'pending_sent' || status === 'pending_received') return { success: false, error: 'Request already pending' };
    const { error } = await client.from('friendships').insert({ user_id: me, friend_id: profileId, status: 'pending' });
    if (error) throw error;
    push(client, profileId, 'New friend request ⛳', `${await myName(client, me)} wants to ride along`,
      { route: '/social?tab=friends', senderId: me }, 'friendRequestReceived');
    capture('friend_request_sent');
    return { success: true };
  } catch {
    return { success: false, error: 'Failed to send request' };
  }
}

export async function sendRequestByCode(client: SupabaseClient, me: string, rawCode: string): Promise<Result> {
  const friendCode = rawCode.trim().toUpperCase();
  if (!friendCode) return { success: false, error: 'Enter a friend code' };
  const stop = limited(me);
  if (stop) return stop;
  const { data, error } = await client.from('profiles').select('id').eq('friend_code', friendCode).maybeSingle();
  if (error || !data) return { success: false, error: 'Friend code not found' };
  return sendRequest(client, me, (data as { id: string }).id);
}

/**
 * Stored phones are digits only, so match by suffix in the database instead of
 * reading every profile's phone (web). Needs at least 7 digits; a leading
 * country code is dropped.
 */
export async function sendRequestByPhone(client: SupabaseClient, me: string, phone: string): Promise<Result> {
  const digits = normalizePhone(phone).slice(-10);
  if (digits.length < 7) return { success: false, error: 'Enter the full phone number' };
  const stop = limited(me);
  if (stop) return stop;
  const { data, error } = await client.from('profiles').select('id').ilike('phone', `%${digits}`).neq('id', me).limit(1);
  if (error) return { success: false, error: 'Failed to send request' };
  const id = (data as { id: string }[] | null)?.[0]?.id;
  return id ? sendRequest(client, me, id) : { success: false, error: 'No user found with that phone number' };
}

/** PostgREST `or` filter for name search; characters that would break the syntax are dropped. */
export function nameSearchFilter(raw: string): string | null {
  const query = raw.trim().replace(/[,()%*"\\]/g, '');
  if (query.length < 2) return null;
  let or = `full_name.ilike.%${query}%,email.ilike.${query}%`;
  const digits = normalizePhone(query);
  if (/^\d{3,}$/.test(digits)) or += `,phone.ilike.%${digits}%`;
  return or;
}

export async function searchByName(client: SupabaseClient, me: string, raw: string): Promise<Person[]> {
  const or = nameSearchFilter(raw);
  if (!or || !searchRateLimiter.checkAndRecord(me).allowed) return [];
  const [{ data, error }] = await Promise.all([
    client.from('profiles').select(PROFILE).or(or).neq('id', me).limit(10),
    loadBlockedUsers(client, me),
  ]);
  if (error || !data) return [];
  const blocked = blockedIdsFor(me);
  return (data as ProfileRow[]).filter((p) => p.id !== me && !blocked.has(p.id)).map(person);
}

export async function acceptRequest(client: SupabaseClient, me: string, request: { friendshipId: string; id: string }): Promise<Result> {
  const { error } = await client.from('friendships')
    .update({ status: 'accepted', accepted_at: new Date().toISOString() }).eq('id', request.friendshipId);
  if (error) return { success: false, error: 'Failed to accept request' };
  push(client, request.id, "You've got a new playing partner ⛳", `${await myName(client, me)} accepted — go beat them`,
    { route: '/social?tab=friends', friendId: me }, 'friendRequestAccepted');
  capture('friend_request_accepted');
  return { success: true };
}

/** Decline a request or remove a friend. */
export async function removeFriendship(client: SupabaseClient, friendshipId: string): Promise<Result> {
  const { error } = await client.from('friendships').delete().eq('id', friendshipId);
  return error ? { success: false, error: 'Something went wrong. Try again.' } : { success: true };
}
