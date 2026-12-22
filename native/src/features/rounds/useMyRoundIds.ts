/** Ids of the rounds the signed-in user created (only the creator may delete one). */
import { useEffect, useState } from 'react';
import { supabase } from '../../supabase';

const NONE: ReadonlySet<string> = new Set();

/** `version` refetches when the list it decorates changes. */
export function useMyRoundIds(userId: string | null, version: unknown): ReadonlySet<string> {
  return useMyRounds(userId, version).ids;
}

/** Same, plus whether the first read has answered (so counts don't flash zero). */
export function useMyRounds(userId: string | null, version: unknown): { ids: ReadonlySet<string>; loaded: boolean } {
  const [mine, setMine] = useState<ReadonlySet<string> | null>(null);
  useEffect(() => {
    if (!userId) { setMine(null); return; }
    let live = true;
    supabase.from('rounds').select('id').eq('created_by', userId).order('created_at', { ascending: false }).limit(200)
      .then(({ data }) => { if (live && data) setMine(new Set(data.map(r => r.id))); }, () => {});
    return () => { live = false; };
  }, [userId, version]);
  return { ids: mine ?? NONE, loaded: mine !== null };
}
