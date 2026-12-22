import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import { useFocusEffect } from 'expo-router';
import { blockedIdsFor, blockedSnapshot, subscribeBlocked } from './moderation';

/** Loads on focus (and when `key` changes), keeping the last data while it refreshes. */
export function useLoad<T>(key: string | null, load: () => Promise<T>) {
  const [state, setState] = useState<{ key: string | null; data: T | null; failed: boolean }>({ key: null, data: null, failed: false });
  const loadRef = useRef(load);
  loadRef.current = load;
  const seq = useRef(0);
  const reload = useCallback(async () => {
    if (!key) return;
    const n = ++seq.current;
    try {
      const data = await loadRef.current();
      if (n === seq.current) setState({ key, data, failed: false });
    } catch {
      if (n === seq.current) setState((s) => ({ key, data: s.key === key ? s.data : null, failed: true }));
    }
  }, [key]);
  useFocusEffect(useCallback(() => { reload(); }, [reload]));
  const current = state.key === key;
  return { data: current ? state.data : null, failed: current && state.failed, reload };
}

/** Who the user has blocked; re-renders on block and unblock. */
export function useBlockedIds(userId: string | null): ReadonlySet<string> {
  useSyncExternalStore(subscribeBlocked, blockedSnapshot, blockedSnapshot);
  return blockedIdsFor(userId);
}
