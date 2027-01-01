import { supabase } from '@/integrations/supabase/client';

export interface ContactMatch {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
  handicap: number | null;
  friend_code: string | null;
  /** The email or phone we asked about (never the stored value). */
  matched_email: string | null;
  matched_phone: string | null;
}

/** The server refuses more than this many emails or phones in one call. */
const CHUNK = 500;

/**
 * Finds people by an exact email or phone. Contact details are private, so the match
 * happens in the database (`find_profiles_by_contact`) and only public fields come back.
 */
export async function findProfilesByContact(emails: string[], phones: string[]): Promise<ContactMatch[]> {
  const matches: ContactMatch[] = [];
  for (let i = 0; i < Math.max(emails.length, phones.length); i += CHUNK) {
    const { data, error } = await supabase.rpc('find_profiles_by_contact', {
      p_emails: emails.slice(i, i + CHUNK),
      p_phones: phones.slice(i, i + CHUNK),
    });
    if (error) throw error;
    matches.push(...(data ?? []));
  }
  return matches;
}
