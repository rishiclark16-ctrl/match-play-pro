/** Ids of the rounds the signed-in user created (only the creator may delete one). */
import { useEffect, useState } from 'react';
import { supabase } from '../../supabase';

/** `version` refetches when the list it decorates changes. */
export function useMyRoundIds(userId: string | null, version: unknown): ReadonlySet<string> {
  const [mine, setMine] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!userId) { setMine(new Set()); return; }
    let live = true;
    supabase.from('rounds').select('id').eq('created_by', userId).order('created_at', { ascending: false }).limit(200)
      .then(({ data }) => { if (live && data) setMine(new Set(data.map(r => r.id))); }, () => {});
    return () => { live = false; };
  }, [userId, version]);
  return mine;
}
