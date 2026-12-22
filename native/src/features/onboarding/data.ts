/** Profile reads and writes for onboarding. */
import { supabase } from '../../supabase';
import type { OnboardingUpdate } from './model';

export interface OnboardingProfile {
  id: string;
  full_name: string | null;
  handicap: number | null;
  phone: string | null;
  tee_preference: string | null;
  home_course_id: string | null;
  home_course_name: string | null;
  avatar_url: string | null;
  has_onboarded: boolean | null;
  tutorials_seen?: string[] | null;
}

export async function loadOnboardingProfile(userId: string): Promise<OnboardingProfile | null> {
  try {
    const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
    return error ? null : (data as unknown as OnboardingProfile | null);
  } catch { return null; }
}

export async function saveProfile(userId: string, update: OnboardingUpdate | { avatar_url: string }): Promise<boolean> {
  try {
    const { error } = await supabase.from('profiles')
      .update({ ...update, updated_at: new Date().toISOString() } as never)
      .eq('id', userId).select('id').single();
    return !error;
  } catch { return false; }
}

const MAX_BYTES = 5 * 1024 * 1024;
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

/** Same bucket and path as useProfile.uploadAvatar: avatars/<user id>/<time>.<ext>. */
export async function uploadAvatar(userId: string, uri: string, mimeType?: string | null): Promise<boolean> {
  try {
    const type = mimeType && EXT[mimeType] ? mimeType : 'image/jpeg';
    const bytes = await (await fetch(uri)).arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > MAX_BYTES) return false;
    const path = `${userId}/${Date.now()}.${EXT[type]}`;
    const { error } = await supabase.storage.from('avatars').upload(path, bytes, { upsert: true, contentType: type });
    if (error) return false;
    const url = supabase.storage.from('avatars').getPublicUrl(path).data?.publicUrl;
    return url ? saveProfile(userId, { avatar_url: url }) : false;
  } catch { return false; }
}
