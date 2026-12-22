import { useCallback, useEffect, useState } from 'react';
import { seen } from '../onboarding/seen';
import type { TutorialKey } from '../onboarding/seenStore';
import { loadOnboardingProfile } from '../onboarding/data';
import { shouldShowTour } from './gate';

/**
 * `visible`: the tour is up. `settled`: nothing more is coming (not wanted, or closed),
 * so other pop-ups may open. Closing, skipping or finishing all count as seen.
 */
export function useTour(key: TutorialKey, userId: string | null, wanted: boolean, delayMs = 0) {
  const [state, setState] = useState<'checking' | 'open' | 'done'>('checking');
  const active = wanted && !!userId;

  useEffect(() => {
    if (!active) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    shouldShowTour(key, seen, () => loadOnboardingProfile(userId))
      .then(show => {
        if (!live) return;
        if (!show) { setState('done'); return; }
        timer = setTimeout(() => setState('open'), delayMs);
      })
      .catch(() => { if (live) setState('done'); });
    return () => { live = false; if (timer) clearTimeout(timer); };
  }, [key, userId, active, delayMs]);

  const close = useCallback(() => {
    setState('done');
    seen.markTutorialSeen(key).catch(() => {});
  }, [key]);

  return { visible: active && state === 'open', settled: !active || state === 'done', close };
}
