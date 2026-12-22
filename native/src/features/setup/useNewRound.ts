/**
 * State + side effects for manual setup. Web: src/pages/NewRound.tsx (keep in step).
 * Friends are loaded the way features/play/useRoundBuilder does (all of them, not paged).
 */
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../supabase';
import { createRound, useAuth } from '../../data';
import { trackRoundCreated } from '../../services/analytics';
import { generateId } from '@/types/golf';
import { getCourseDetailsApi, searchCoursesApi } from '../play/courseApi';
import type { CourseCandidate } from '@/lib/roundPlan/courseMatch';
import { applyExtras, DEFAULT_EXTRAS, extrasProblem, type SetupExtras } from './setupExtras';
import { guestCount, initialSetup, setupProblem, toCreateInput, type SetupPlayer, type SetupState } from './setupModel';

export interface Friend { profileId: string; name: string; handicap: number | null }

async function loadFriends(userId: string): Promise<Friend[]> {
  const { data: links } = await supabase.from('friendships').select('user_id, friend_id').eq('status', 'accepted')
    .or(`user_id.eq.${userId},friend_id.eq.${userId}`).limit(1000);
  const ids = (links ?? []).map(l => (l.user_id === userId ? l.friend_id : l.user_id));
  if (!ids.length) return [];
  const { data } = await supabase.from('profiles').select('id, full_name, handicap').in('id', ids);
  return (data ?? []).filter(p => p.full_name).map(p => ({ profileId: p.id, name: p.full_name as string, handicap: p.handicap ?? null }));
}

export function useNewRound() {
  const { userId } = useAuth();
  const [state, setState] = useState<SetupState | null>(null);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [results, setResults] = useState<CourseCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [extras, setExtras] = useState<SetupExtras>(DEFAULT_EXTRAS);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    supabase.from('profiles').select('full_name, handicap').eq('id', userId).maybeSingle().then(({ data }) => {
      if (!live) return;
      const me: SetupPlayer = { key: generateId(), name: data?.full_name || 'You', handicap: data?.handicap ?? null, profileId: userId };
      setState(s => s ?? initialSetup(me));
    }, () => { if (live) setState(s => s ?? initialSetup({ key: generateId(), name: 'You', handicap: null, profileId: userId })); });
    loadFriends(userId).then(f => { if (live) setFriends(f); }).catch(() => {});
    return () => { live = false; };
  }, [userId]);

  const update = useCallback((fn: (s: SetupState) => SetupState) => setState(s => (s ? fn(s) : s)), []);

  const search = useCallback(async (q: string) => {
    setSearching(true); setError(null);
    try { setResults(await searchCoursesApi(q)); } catch { setError("Couldn't search courses. Check your connection."); setResults([]); }
    setSearching(false);
  }, []);

  const pickCourse = useCallback(async (c: CourseCandidate) => {
    setError(null);
    const details = await getCourseDetailsApi(c.id).catch(() => null);
    const full = details ?? { ...c };
    const tees = full.tees?.male?.length ? full.tees.male : full.tees?.female ?? [];
    update(s => ({ ...s, course: full, tee: tees[0] ?? null }));
  }, [update]);

  /** Returns the new round id, or null with `error` set. */
  const start = useCallback(async (): Promise<string | null> => {
    if (!state) return null;
    const problem = setupProblem(state) ?? extrasProblem(state, extras);
    if (problem) { setError(problem); return null; }
    setCreating(true); setError(null);
    const tees = state.course?.tees?.male?.length ? state.course.tees.male : state.course?.tees?.female ?? [];
    const input = applyExtras(toCreateInput(state, generateId(), generateId), state, extras, tees);
    const res = await createRound(input);
    setCreating(false);
    if (!res.ok) { setError(res.error); return null; }
    trackRoundCreated({ roundId: res.roundId, guests: guestCount(state), holes: input.holes, playerCount: input.players.length, gameTypes: input.games.map(g => g.type), hasStakes: input.games.some(g => (g.stakes ?? 0) > 0) });
    return res.roundId;
  }, [state, extras]);

  return { extras, setExtras, state, update, friends, results, searching, search, pickCourse, creating, error, setError, start };
}
