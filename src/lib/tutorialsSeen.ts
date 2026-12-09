/**
 * Tutorials and onboarding show once per person, ever.
 *
 * The record lives in two places:
 * - this phone (localStorage), so the answer is instant and works offline;
 * - the profile (`profiles.tutorials_seen`, `profiles.has_onboarded`), so a
 *   reinstall or a new phone doesn't show them again.
 *
 * Closing or skipping a tutorial counts as seeing it.
 */
import { supabase } from '@/integrations/supabase/client';

export type TutorialKey = 'app' | 'scorecard' | 'ai_builder';

const SEEN_KEY = 'match-tutorials-seen';
const ONBOARDED_KEY = 'match-onboarded';
// Older per-tutorial records, still honoured.
const LEGACY_AI_BUILDER_KEY = 'ai_builder_tutorial_seen_v1';
const LEGACY_SETTINGS_KEY = 'match-golf-settings';

function readList(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function writeList(key: string, list: string[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(new Set(list))));
  } catch {
    // Storage can be unavailable (private mode); the profile still records it.
  }
}

function legacySeen(key: TutorialKey): boolean {
  try {
    if (key === 'ai_builder') return !!localStorage.getItem(LEGACY_AI_BUILDER_KEY);
    if (key === 'scorecard') {
      const raw = localStorage.getItem(LEGACY_SETTINGS_KEY);
      if (!raw) return false;
      const s = JSON.parse(raw) as { tutorialViewCount?: number; tutorialDismissed?: boolean };
      return (s.tutorialViewCount ?? 0) >= 1 || s.tutorialDismissed === true;
    }
  } catch {
    // ignore
  }
  return false;
}

export function hasSeenTutorial(key: TutorialKey): boolean {
  return readList(SEEN_KEY).includes(key) || legacySeen(key);
}

/** Records the tutorial as seen on this phone and on the profile. */
export function markTutorialSeen(key: TutorialKey): void {
  writeList(SEEN_KEY, [...readList(SEEN_KEY), key]);
  void (async () => {
    try {
      await supabase.rpc('mark_tutorial_seen', { p_key: key });
    } catch {
      // Offline: this phone still remembers.
    }
  })();
}

/** Copies what the profile says onto this phone (call when the profile loads). */
export function syncSeenFromProfile(profile: {
  id: string;
  has_onboarded?: boolean | null;
  tutorials_seen?: string[] | null;
}): void {
  if (profile.tutorials_seen?.length) {
    writeList(SEEN_KEY, [...readList(SEEN_KEY), ...profile.tutorials_seen]);
  }
  if (profile.has_onboarded) markOnboardedOnDevice(profile.id);
}

export function hasOnboardedOnDevice(userId: string): boolean {
  return readList(ONBOARDED_KEY).includes(userId);
}

export function markOnboardedOnDevice(userId: string): void {
  writeList(ONBOARDED_KEY, [...readList(ONBOARDED_KEY), userId]);
}

/**
 * Whether to send this person to onboarding. Only when the profile says they
 * haven't finished it and this phone has never seen them finish it.
 */
export function needsOnboarding(profile: { id: string; has_onboarded?: boolean | null }): boolean {
  if (profile.has_onboarded !== false) return false;
  return !hasOnboardedOnDevice(profile.id);
}
