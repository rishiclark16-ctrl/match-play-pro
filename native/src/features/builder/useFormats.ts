import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../data';
import { supabase } from '../../supabase';
import type { PersonalGameFormat } from '@/types/houseGame';
import { loadFormats } from './api';

/** The user's saved formats; `loading` true until the first load finishes. */
export function useFormats() {
  const { userId } = useAuth();
  const [formats, setFormats] = useState<PersonalGameFormat[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    if (!userId) { setFormats([]); setLoading(false); return; }
    try { setFormats(await loadFormats(supabase, userId)); setFailed(false); } catch { setFailed(true); } finally { setLoading(false); }
  }, [userId]);
  useEffect(() => { void reload(); }, [reload]);
  return { formats, loading, failed, reload, setFormats };
}
