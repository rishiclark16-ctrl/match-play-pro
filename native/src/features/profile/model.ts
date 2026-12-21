/**
 * Pure profile form model: validation, canonical form and dirty check.
 * Mirrors web src/pages/Profile.tsx + src/lib/validation.ts rules without
 * importing zod (not a native dependency). The DB trigger
 * normalize_profile_fields (P2.13b) canonicalises again server side.
 */
export const MAX_NAME = 50;
export const MAX_HANDICAP = 54;
export const MIN_HANDICAP = -10;

export interface ProfileRow {
  full_name: string | null;
  handicap: number | null;
  phone: string | null;
  home_course_id: string | null;
  home_course_name: string | null;
  friend_code: string | null;
}

export interface ProfileForm { name: string; handicap: string; phone: string; homeCourseId: string | null; homeCourseName: string | null }

export type ProfilePatch = Pick<ProfileRow, 'full_name' | 'handicap' | 'phone' | 'home_course_id' | 'home_course_name'>;

/** Same as web normalizePhone: digits only. */
export function normalizePhone(input: string | null | undefined): string {
  return (input ?? '').replace(/\D/g, '');
}

export function sanitizeName(input: string): string {
  return input.replace(/<[^>]*>/g, '').replace(/[<>'"&]/g, '').trim();
}

export function formFromRow(r: ProfileRow): ProfileForm {
  return {
    name: r.full_name ?? '',
    handicap: r.handicap == null ? '' : String(r.handicap),
    phone: r.phone ?? '',
    homeCourseId: r.home_course_id,
    homeCourseName: r.home_course_name,
  };
}

export interface FieldErrors { name?: string; handicap?: string; phone?: string }

export function validateForm(f: ProfileForm): FieldErrors {
  const e: FieldErrors = {};
  const name = sanitizeName(f.name);
  if (!name) e.name = 'Name is required';
  else if (name.length > MAX_NAME) e.name = `Name must be ${MAX_NAME} characters or less`;
  const h = f.handicap.trim();
  if (h) {
    const n = Number(h);
    if (!/^[+-]?\d+(\.\d+)?$/.test(h) || Number.isNaN(n)) e.handicap = 'Handicap must be a number';
    else if (n > MAX_HANDICAP) e.handicap = `Handicap cannot exceed ${MAX_HANDICAP}`;
    else if (n < MIN_HANDICAP) e.handicap = `Handicap cannot be below ${MIN_HANDICAP}`;
  }
  const p = normalizePhone(f.phone);
  if (p && (p.length < 7 || p.length > 15)) e.phone = 'Enter a full phone number';
  return e;
}

export function hasErrors(e: FieldErrors): boolean { return Object.keys(e).length > 0; }

/** What would be stored: same canonical form as the web autosave. */
export function canonical(f: ProfileForm): ProfilePatch {
  const h = f.handicap.trim() ? parseFloat(f.handicap) : NaN;
  return {
    full_name: sanitizeName(f.name) || null,
    handicap: Number.isNaN(h) ? null : Math.round(h * 10) / 10,
    phone: normalizePhone(f.phone) || null,
    home_course_id: f.homeCourseId,
    home_course_name: f.homeCourseId ? f.homeCourseName : null,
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
