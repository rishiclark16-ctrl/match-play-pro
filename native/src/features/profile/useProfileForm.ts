import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../supabase';
import { diff, formFromRow, hasErrors, validateForm, type FieldErrors, type ProfileForm, type ProfileRow } from './model';

const COLS = 'full_name, handicap, phone, email, tee_preference, home_course_id, home_course_name, friend_code, avatar_url';
const AUTOSAVE_MS = 800;

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

/** Loads the signed-in user's profile and autosaves valid edits (debounced). */
export function useProfileForm(userId: string | null) {
  const [saved, setSaved] = useState<ProfileRow | null>(null);
  const [form, setForm] = useState<ProfileForm | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    setLoadError(null);
    const { data, error } = await supabase.from('profiles').select(COLS).eq('id', userId).maybeSingle();
    if (error || !data) { setLoadError("Couldn't load your profile."); return; }
    const row = data as unknown as ProfileRow;
    setSaved(row);
    setForm(formFromRow(row));
  }, [userId]);

  useEffect(() => { load(); }, [load]);

  const errors: FieldErrors = form ? validateForm(form) : {};

  useEffect(() => {
    if (!form || !saved || !userId) return;
    const patch = hasErrors(validateForm(form)) ? null : diff(form, saved);
    if (!patch) {
      // The edit was undone or isn't saveable: don't leave "Saving…" up.
      setStatus(st => (st === 'saving' ? 'idle' : st));
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    // At once, so "Saved" never refers to an older edit.
    setStatus('saving');
    timer.current = setTimeout(async () => {
      const { data, error } = await supabase.from('profiles').update(patch as never).eq('id', userId).select(COLS).single();
      if (error || !data) { setStatus('error'); return; }
      // The DB trigger may normalise further; keep what it stored as the baseline.
      setStatus('saved');
      setSaved(data as unknown as ProfileRow);
    }, AUTOSAVE_MS);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [form, saved, userId]);

  const update = useCallback((p: Partial<ProfileForm>) => setForm(f => (f ? { ...f, ...p } : f)), []);
  const setAvatar = useCallback((avatar_url: string) => setSaved(r => (r ? { ...r, avatar_url } : r)), []);
  return { form, saved, errors, status, loadError, reload: load, update, setAvatar };
}
