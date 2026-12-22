/**
 * Pure profile form model: validation, canonical form and dirty check.
 * Mirrors web src/pages/Profile.tsx, using the shared zod rules in
 * src/lib/validation.ts. The DB trigger normalize_profile_fields (P2.13b)
 * canonicalises again server side.
 */
import { normalizePhone, sanitizeString, validateHandicap, validatePlayerName } from '@/lib/validation';

export { normalizePhone };

/** Same choices as web components/profile/TeePreferencePicker. */
export const TEE_OPTIONS = [
  { value: 'blue', label: 'Blue', dot: '#2563EB' },
  { value: 'white', label: 'White', dot: '#FFFFFF' },
  { value: 'gold', label: 'Gold', dot: '#EAB308' },
  { value: 'red', label: 'Red', dot: '#DC2626' },
] as const;

export interface ProfileRow {
  full_name: string | null;
  handicap: number | null;
  phone: string | null;
  email: string | null;
  tee_preference: string | null;
  home_course_id: string | null;
  home_course_name: string | null;
  friend_code: string | null;
  avatar_url: string | null;
}

export interface ProfileForm {
  name: string; handicap: string; phone: string; email: string;
  teePreference: string | null; homeCourseId: string | null; homeCourseName: string | null;
}

export type ProfilePatch = Omit<ProfileRow, 'friend_code' | 'avatar_url'>;

export function formFromRow(r: ProfileRow): ProfileForm {
  return {
    name: r.full_name ?? '',
    handicap: r.handicap == null ? '' : String(r.handicap),
    phone: r.phone ?? '',
    email: r.email ?? '',
    teePreference: r.tee_preference,
    homeCourseId: r.home_course_id,
    homeCourseName: r.home_course_name,
  };
}

export interface FieldErrors { name?: string; handicap?: string; phone?: string; email?: string }

export function validateForm(f: ProfileForm): FieldErrors {
  const e: FieldErrors = {};
  const name = validatePlayerName(f.name.trim());
  if (!name.success) e.name = name.error;
  const h = f.handicap.trim();
  if (h) {
    // The shared schema reads "abc" as "no handicap"; reject it first.
    if (!/^[+-]?\d+(\.\d+)?$/.test(h)) e.handicap = 'Handicap must be a number';
    else {
      const r = validateHandicap(h);
      if (!r.success) e.handicap = r.error;
    }
  }
  const p = normalizePhone(f.phone);
  if (p && (p.length < 7 || p.length > 15)) e.phone = 'Enter a full phone number';
  const email = f.email.trim();
  // Friend search matches the whole address, so don't save a half-typed one.
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) e.email = 'Enter a full email address';
  return e;
}

export function hasErrors(e: FieldErrors): boolean { return Object.keys(e).length > 0; }

/** What would be stored: same canonical form as the web autosave. */
export function canonical(f: ProfileForm): ProfilePatch {
  const h = f.handicap.trim() ? parseFloat(f.handicap) : NaN;
  return {
    full_name: sanitizeString(f.name) || null,
    handicap: Number.isNaN(h) ? null : Math.round(h * 10) / 10,
    phone: normalizePhone(f.phone) || null,
    email: f.email.trim().toLowerCase() || null,
    tee_preference: f.teePreference,
    home_course_id: f.homeCourseId,
    // Clearing sets both to null; an old profile with a name and no id keeps its name.
    home_course_name: f.homeCourseName,
  };
}

/** Changed fields only (null = nothing to save). */
export function diff(f: ProfileForm, saved: ProfileRow): Partial<ProfilePatch> | null {
  const c = canonical(f);
  const out: Partial<ProfilePatch> = {};
  (Object.keys(c) as (keyof ProfilePatch)[]).forEach(k => {
    if ((c[k] ?? null) !== (saved[k] ?? null)) (out as Record<string, unknown>)[k] = c[k];
  });
  return Object.keys(out).length ? out : null;
}

export const DELETE_WORD = 'DELETE';
export const canDelete = (typed: string) => typed.trim() === DELETE_WORD;

/** Kept for onboarding (same rules as the profile name field). */
export const MAX_NAME = 50;
export function sanitizeName(input: string): string {
  return input.replace(/<[^>]*>/g, '').replace(/[<>'"&]/g, '').trim();
}
