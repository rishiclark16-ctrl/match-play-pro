import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';

/**
 * Calls `onResume` when the app comes back: the phone is unlocked or the app returns
 * from the background (native), the tab becomes visible (web), or the connection
 * returns. Realtime misses whatever happened while the socket was asleep, so screens
 * showing live data refetch here.
 */
export function useOnResume(onResume: () => void, enabled = true): void {
  const cb = useRef(onResume);
  cb.current = onResume;

  useEffect(() => {
    if (!enabled) return;
    let last = 0;
    // Resume, visibility and online often fire together; one refetch is enough.
    const fire = () => {
      const now = Date.now();
      if (now - last < 2000) return;
      last = now;
      cb.current();
    };
    const onVisible = () => { if (document.visibilityState === 'visible') fire(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', fire);

    let listener: { remove: () => void } | null = null;
    let cancelled = false;
    if (Capacitor.isNativePlatform()) {
      App.addListener('appStateChange', ({ isActive }) => { if (isActive) fire(); })
        .then(l => { if (cancelled) l.remove(); else listener = l; })
        .catch(() => { /* no native listener: visibility and online still work */ });
    }
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', fire);
      listener?.remove();
    };
  }, [enabled]);
}
