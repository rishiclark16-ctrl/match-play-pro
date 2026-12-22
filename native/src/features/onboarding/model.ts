/**
 * Pure onboarding steps and what each saves. Port of src/pages/Onboarding.tsx
 * (keep in step). Handicap range as in useProfile.updateProfile (-5 to 54).
 */
import { normalizePhone, sanitizeName, MAX_NAME } from '../profile/model';

export const STEPS = ['name', 'photo', 'phone', 'handicap', 'tees', 'course'] as const;
export type Step = (typeof STEPS)[number];

export const TEE_OPTIONS = ['Black', 'Blue', 'White', 'Gold', 'Red'] as const;

export interface Answers {
  name: string;
  phone: string;
  handicap: string;
  tee: string;
  course: { id: string; name: string } | null;
}

export function nameError(raw: string): string | null {
  const name = sanitizeName(raw);
  if (!name) return 'Please enter a valid name';
  return name.length > MAX_NAME ? `Name must be ${MAX_NAME} characters or less` : null;
}

export function handicapError(raw: string): string | null {
  const t = raw.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isNaN(n) || n < -5 || n > 54 ? 'Handicap must be between -5 and 54' : null;
}

export interface OnboardingUpdate {
  has_onboarded: true;
  full_name?: string;
  handicap?: number;
  tee_preference?: string;
  home_course_id?: string;
  home_course_name?: string;
  phone?: string;
}

/** Everything answered, in the form it's stored. Skipped answers are left alone. */
export function finishUpdate(a: Answers): OnboardingUpdate {
  const u: OnboardingUpdate = { has_onboarded: true };
  const name = sanitizeName(a.name);
  if (name) u.full_name = name;
  const h = a.handicap.trim().replace(',', '.');
  if (h && !handicapError(h)) u.handicap = Math.round(Number(h) * 10) / 10;
  if (a.tee) u.tee_preference = a.tee;
  if (a.course) { u.home_course_id = a.course.id; u.home_course_name = a.course.name; }
  const phone = normalizePhone(a.phone);
  if (phone) u.phone = phone;
  return u;
}

/** Same label the web HomeCourseSelector stores. */
export function courseLabel(c: { course_name?: string | null; club_name?: string | null }): string {
  return c.club_name ? `${c.course_name} - ${c.club_name}` : (c.course_name ?? '');
}
