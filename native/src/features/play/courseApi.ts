/**
 * golf-course-lookup clients for buildDraft. Native copy of
 * src/lib/roundPlan/courseApi.ts (keep in step): same endpoint and auth, but
 * reads the native Supabase URL/key instead of import.meta.env.
 */
import type { CourseCandidate } from '@/lib/roundPlan/courseMatch';
import type { CourseDetails } from '@/lib/roundPlan/buildDraft';
import { supabase, SUPABASE_KEY, SUPABASE_URL } from '../../supabase';

async function authHeader(): Promise<Record<string, string>> {
  const { data: { session } } = await supabase.auth.getSession();
  return { Authorization: `Bearer ${session?.access_token ?? SUPABASE_KEY}`, apikey: SUPABASE_KEY };
}
const base = () => `${SUPABASE_URL}/functions/v1/golf-course-lookup`;

export async function searchCoursesApi(query: string): Promise<CourseCandidate[]> {
  if (query.trim().length < 3) return [];
  const res = await fetch(`${base()}?action=search&query=${encodeURIComponent(query)}`, { headers: await authHeader() });
  if (!res.ok) throw new Error(`Course search failed: ${res.status}`);
  const data = await res.json();
  return (data.courses ?? []).map((c: CourseCandidate) => ({ ...c, id: String(c.id) }));
}

export async function getCourseDetailsApi(id: string): Promise<CourseDetails | null> {
  const res = await fetch(`${base()}?action=details&id=${encodeURIComponent(id)}`, { headers: await authHeader() });
  if (!res.ok) return null;
  const data = await res.json();
  const c = data.course ?? data;
  return c ? { ...c, id: String(c.id) } : null;
}
