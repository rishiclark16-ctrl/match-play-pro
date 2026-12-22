/**
 * Whether a tour should open. Pure: the seen record and the profile read are injected.
 * The profile is read first so a reinstall or a new phone doesn't show it again; if
 * it can't be read we stay quiet (it shows next time) rather than repeat ourselves.
 */
import type { SeenProfile, TutorialKey } from '../onboarding/seenStore';

export interface SeenReader {
  hasSeenTutorial(key: TutorialKey): Promise<boolean>;
  syncSeenFromProfile(profile: SeenProfile): Promise<void>;
}

export async function shouldShowTour(key: TutorialKey, seen: SeenReader, loadProfile: () => Promise<SeenProfile | null>): Promise<boolean> {
  if (await seen.hasSeenTutorial(key)) return false;
  const profile = await loadProfile();
  if (!profile) return false;
  await seen.syncSeenFromProfile(profile);
  return !(await seen.hasSeenTutorial(key));
}
