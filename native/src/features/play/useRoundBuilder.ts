/**
 * Native "say it and play": sentence -> plan (plan-round, else offline parser)
 * -> draft (shared buildDraft) -> round. Port of src/hooks/useRoundBuilder.ts
 * (keep in step). The screen owns presentation.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../supabase';
import { useAuth, createRound } from '../../data';
import { useSubscription } from '../subscription';
import { requestPushPermission } from '../push';
import { track, trackRoundCreated } from '../../services/analytics';
import { generateId } from '@/types/golf';
import { localParse } from '@/lib/roundPlan/localParse';
import { planRoundWithAI, reportPlanFallback, type InvokePlanRound } from '@/lib/planRoundClient';
import { buildDraft, canTeeOff, type DraftDeps, type DraftOverrides, type RoundDraft } from '@/lib/roundPlan/buildDraft';
import { mergeOverrides } from '@/lib/roundPlan/overrides';
import type { PlanSource, RoundPlan } from '@/lib/roundPlan/types';
import type { FriendLike } from '@/lib/roundPlan/names';
import { searchCoursesApi, getCourseDetailsApi } from './courseApi';
import { draftToCreateInput, draftedProps } from './playModel';

export type BuilderPhase = 'idle' | 'thinking' | 'review' | 'creating';
const PUSH_ASKED_KEY = 'match.push_asked_after_first_round';

async function fetchAllFriends(userId: string): Promise<FriendLike[]> {
  const { data: links } = await supabase.from('friendships').select('user_id, friend_id').eq('status', 'accepted')
    .or(`user_id.eq.${userId},friend_id.eq.${userId}`).limit(1000);
  const ids = (links ?? []).map(l => (l.user_id === userId ? l.friend_id : l.user_id));
  if (!ids.length) return [];
  const { data: profiles } = await supabase.from('profiles').select('id, full_name, handicap').in('id', ids);
  return (profiles ?? []).filter(p => p.full_name).map(p => ({ profileId: p.id, name: p.full_name as string, handicap: p.handicap ?? null }));
}

type Me = { name: string; handicap: number | null; teePreference: string | null };
async function fetchMe(userId: string): Promise<Me> {
  const { data } = await supabase.from('profiles').select('full_name, handicap, tee_preference').eq('id', userId).maybeSingle();
  return { name: data?.full_name || 'You', handicap: data?.handicap ?? null, teePreference: data?.tee_preference ?? null };
}

const invokePlanRound: InvokePlanRound = body => supabase.functions.invoke('plan-round', { body });

/** Asks for push permission once, after the user's first round from this phone. */
async function askPushOnce(userId: string) {
  try {
    if (await AsyncStorage.getItem(PUSH_ASKED_KEY)) return;
    await AsyncStorage.setItem(PUSH_ASKED_KEY, String(Date.now()));
    await requestPushPermission(userId);
  } catch { /* never blocks the round */ }
}

export function useRoundBuilder() {
  const { userId } = useAuth();
  const { isPro, limits } = useSubscription();
  const [friends, setFriends] = useState<FriendLike[]>([]);
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    fetchAllFriends(userId).then(f => { if (live) setFriends(f); }).catch(() => {});
    fetchMe(userId).then(m => { if (live) setMe(m); }).catch(() => { if (live) setMe({ name: 'You', handicap: null, teePreference: null }); });
    return () => { live = false; };
  }, [userId]);

  const [phase, setPhase] = useState<BuilderPhase>('idle');
  const [draft, setDraft] = useState<RoundDraft | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const planRef = useRef<{ plan: RoundPlan; text: string; source: PlanSource } | null>(null);
  const overridesRef = useRef<DraftOverrides>({});

  const deps = useMemo<DraftDeps | null>(() => (!userId || !me ? null : {
    searchCourses: searchCoursesApi,
    getCourseDetails: getCourseDetailsApi,
    friends,
    user: { profileId: userId, ...me },
    isPro,
    maxPlayers: limits.maxPlayers,
    generateId,
  }), [userId, me, friends, isPro, limits.maxPlayers]);

  const run = useCallback(async (text: string) => {
    if (!deps) return;
    const clean = text.trim();
    if (clean.length < 3) return;
    setPhase('thinking');
    setFailure(null);
    overridesRef.current = {};
    const started = Date.now();
    const result = await planRoundWithAI(clean, deps.friends.map(f => f.name), { invoke: invokePlanRound });
    if (result.fallback) reportPlanFallback(result.fallback, { isOnline: () => true });
    const plan = result.plan ?? localParse(clean);
    const source: PlanSource = result.plan ? 'ai' : 'local';
    planRef.current = { plan, text: clean, source };
    try {
      const d = await buildDraft(plan, clean, source, deps);
      setDraft(d);
      setPhase('review');
      track('ai_round_drafted', draftedProps(d, source, Date.now() - started));
    } catch {
      setFailure("Couldn't set that up. Try again.");
      setPhase('idle');
    }
  }, [deps]);

  const update = useCallback(async (o: DraftOverrides) => {
    if (!deps || !planRef.current) return;
    overridesRef.current = mergeOverrides(overridesRef.current, o);
    const { plan, text, source } = planRef.current;
    setDraft(await buildDraft(plan, text, source, deps, overridesRef.current));
  }, [deps]);

  const reset = useCallback(() => { setPhase('idle'); setDraft(null); setFailure(null); }, []);

  /** Returns the new round id, or null (failure is set). */
  const teeOff = useCallback(async (): Promise<string | null> => {
    if (!draft || !draft.course || !canTeeOff(draft) || !userId) return null;
    setPhase('creating');
    setFailure(null);
    const res = await createRound(draftToCreateInput(draft, generateId()));
    if (res.ok) {
      track('ai_round_started', { source: draft.source, games: draft.games.map(g => g.type), players: draft.players.length });
      trackRoundCreated({ roundId: res.roundId, guests: draft.players.filter((p, i) => i > 0 && !p.profileId).length, holes: draft.holes, playerCount: draft.players.length, gameTypes: draft.games.map(g => g.type), hasStakes: draft.games.some(g => (g.stakes ?? 0) > 0) });
      void askPushOnce(userId);
      return res.roundId;
    }
    setPhase('review');
    setFailure(res.error);
    return null;
  }, [draft, userId]);

  return { phase, draft, failure, ready: !!deps, run, update, reset, teeOff, isPro };
}
