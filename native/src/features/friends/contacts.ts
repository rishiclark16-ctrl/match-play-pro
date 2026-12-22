/**
 * Find friends in the phone's contacts, port of src/hooks/useContacts.ts (keep in step).
 * Phones are matched on their last 10 digits, so "+1 (555) …" finds a stored "555…".
 * Emails and numbers are sent to our server to match; nothing is stored.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchRelationRows, normalizePhone, relationWith, type Relation } from '../social/friends';
import { blockedIdsFor, loadBlockedUsers } from '../../data/moderation';

export interface DeviceContact { id: string; name: string; emails: string[]; phones: string[] }
export interface Match extends DeviceContact { profileId: string; profileName: string | null; handicap: number | null; status: Relation }
export interface Matched { matched: Match[]; unmatched: DeviceContact[] }

/** What a number is compared by; '' when too short to be a phone number. */
export const phoneKey = (raw: string): string => {
  const digits = normalizePhone(raw);
  return digits.length < 7 ? '' : digits.slice(-10);
};

/** Stored forms to ask for: stored numbers are digits, with or without the US country code. */
export function phoneVariants(raw: string): string[] {
  const digits = normalizePhone(raw);
  const key = phoneKey(raw);
  if (!key) return [];
  return [...new Set([digits, key, ...(key.length === 10 ? [`1${key}`] : [])])];
}

/** Keeps contacts with a name and a way to reach them. */
export function toContacts(raw: { id?: string; name?: string; emails?: { email?: string }[]; phoneNumbers?: { number?: string }[] }[]): DeviceContact[] {
  return raw.flatMap((c, i) => {
    const emails = (c.emails ?? []).map((e) => e.email?.trim().toLowerCase() ?? '').filter(Boolean);
    const phones = (c.phoneNumbers ?? []).map((p) => normalizePhone(p.number)).filter((p) => p.length >= 7);
    return c.name && (emails.length || phones.length) ? [{ id: c.id ?? String(i), name: c.name, emails, phones }] : [];
  }).sort((a, b) => a.name.localeCompare(b.name));
}

type ProfileRow = { id: string; full_name: string | null; handicap: number | null; email: string | null; phone: string | null };

/** Pairs each contact with at most one profile: email first, then phone. */
export function pairContacts(contacts: DeviceContact[], profiles: ProfileRow[]): { pairs: [DeviceContact, ProfileRow][]; unmatched: DeviceContact[] } {
  const byEmail = new Map(profiles.filter((p) => p.email).map((p) => [p.email!.toLowerCase(), p]));
  const byPhone = new Map(profiles.filter((p) => phoneKey(p.phone ?? '')).map((p) => [phoneKey(p.phone!), p]));
  const used = new Set<string>();
  const pairs: [DeviceContact, ProfileRow][] = [];
  const unmatched: DeviceContact[] = [];
  for (const c of contacts) {
    const p = c.emails.map((e) => byEmail.get(e)).find(Boolean) ?? c.phones.map((n) => byPhone.get(phoneKey(n))).find(Boolean);
    if (!p) unmatched.push(c);
    else if (!used.has(p.id)) { used.add(p.id); pairs.push([c, p]); }
  }
  return { pairs, unmatched };
}

const chunks = <T,>(list: T[], size = 80): T[][] => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/** Throws on failure. */
export async function matchContacts(client: SupabaseClient, me: string, contacts: DeviceContact[]): Promise<Matched> {
  const emails = [...new Set(contacts.flatMap((c) => c.emails))];
  const phones = [...new Set(contacts.flatMap((c) => c.phones.flatMap(phoneVariants)))];
  const [rows] = await Promise.all([fetchRelationRows(client, me), loadBlockedUsers(client, me)]);
  const found = new Map<string, ProfileRow>();
  const queries = [...chunks(emails).map((v) => ['email', v] as const), ...chunks(phones).map((v) => ['phone', v] as const)];
  for (const batch of chunks(queries, 4)) {
    await Promise.all(batch.map(async ([column, values]) => {
      const { data, error } = await client.from('profiles').select('id, full_name, handicap, email, phone').in(column, values).neq('id', me);
      if (error) throw error;
      for (const p of (data ?? []) as ProfileRow[]) found.set(p.id, p);
    }));
  }
  const blocked = blockedIdsFor(me);
  const { pairs, unmatched } = pairContacts(contacts, [...found.values()].filter((p) => p.id !== me));
  return {
    matched: pairs.filter(([, p]) => !blocked.has(p.id)).map(([c, p]) => ({
      ...c, profileId: p.id, profileName: p.full_name, handicap: p.handicap, status: relationWith(rows, me, p.id).status,
    })),
    unmatched,
  };
}
