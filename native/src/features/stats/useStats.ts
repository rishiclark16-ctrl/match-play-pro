import { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { computeUserStats, type GolfStats } from '@/lib/computeUserStats';
import { supabase } from '../../supabase';
import { useAuth } from '../../data';
import type { LoadState } from '../../data/contracts';

/** The signed-in user's all-time stats, from the shared web aggregation. */
export function useStats(): LoadState<GolfStats> & { refresh: () => void } {
  const { userId } = useAuth();
  const [state, setState] = useState<LoadState<GolfStats>>({ status: 'loading' });
  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const data = await computeUserStats(userId, supabase as unknown as SupabaseClient);
      setState({ status: 'ready', data, stale: false });
    } catch {
      setState(prev => prev.status === 'ready' ? { ...prev, stale: true }
        : { status: 'error', message: "Couldn't load your stats. Check your signal.", retry: () => { void load(); } });
    }
  }, [userId]);
  useEffect(() => { void load(); }, [load]);
  return { ...state, refresh: () => { void load(); } } as LoadState<GolfStats> & { refresh: () => void };
}
