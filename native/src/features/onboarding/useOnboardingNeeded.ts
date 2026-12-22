import { useEffect, useState } from 'react';
import { seen } from './seen';
import { needsOnboarding } from './seenStore';
import { loadOnboardingProfile } from './data';

/**
 * True once we know the signed-in golfer still has onboarding to do. False while
 * checking, on any error (never trap someone offline) and after they finish.
 */
export function useOnboardingNeeded(userId: string | null): boolean {
  const [neededFor, setNeededFor] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    let done = false;
    const off = seen.onOnboarded(id => {
      if (id !== userId) return;
      done = true;
      setNeededFor(null);
    });
    (async () => {
      if (await seen.hasOnboardedOnDevice(userId)) return;
      const profile = await loadOnboardingProfile(userId);
      if (!profile) return;
      const needs = needsOnboarding(profile, await seen.hasOnboardedOnDevice(userId));
      await seen.syncSeenFromProfile(profile);
      if (live && !done && needs) setNeededFor(userId);
    })().catch(() => {});
    return () => { live = false; off(); };
  }, [userId]);

  return !!userId && neededFor === userId;
}
