/** Membership and chat for one round's watch party (same queries and RPCs as the web hooks). */
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../supabase';
import { uniqueChannelName } from '../../data/scoreQueue';
import { eligibility, mapMessages, type ChatMessage } from './model';

export interface Party {
  loading: boolean; error: string | null; eligible: boolean; member: boolean; complete: boolean; watching: number;
}

export function useWatchParty(roundId: string, userId: string | null) {
  const [party, setParty] = useState<Party>({ loading: true, error: null, eligible: false, member: false, complete: false, watching: 0 });
  const [attempt, setAttempt] = useState(0);
  const autoJoined = useRef(false);

  const countMembers = useCallback(async () => {
    const { data } = await supabase.from('watch_party_members').select('id').eq('round_id', roundId).is('left_at', null);
    if (data) setParty(p => ({ ...p, watching: data.length }));
  }, [roundId]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setParty(p => ({ ...p, loading: true, error: null }));
    (async () => {
      try {
        const [friend, membership, round, player] = await Promise.all([
          supabase.rpc('is_friend_of_any_player', { p_round_id: roundId, p_user_id: userId }),
          supabase.from('watch_party_members').select('id').eq('round_id', roundId).eq('profile_id', userId).is('left_at', null).maybeSingle(),
          supabase.from('rounds').select('status').eq('id', roundId).maybeSingle(),
          supabase.from('players').select('id').eq('round_id', roundId).eq('profile_id', userId).limit(1),
        ]);
        if (friend.error && membership.error && round.error) throw friend.error;
        if (cancelled) return;
        const complete = round.data?.status === 'complete';
        const isPlayer = !!player.data?.length;
        setParty(p => ({ ...p, loading: false, complete, member: !!membership.data, eligible: eligibility({ friend: friend.data === true, isPlayer, complete }) }));
        countMembers();
      } catch {
        if (!cancelled) setParty(p => ({ ...p, loading: false, error: 'Failed to load Watch Party' }));
      }
    })();
    const ch = supabase.channel(uniqueChannelName(`watch_party:${roundId}`))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'watch_party_members', filter: `round_id=eq.${roundId}` }, () => { countMembers(); })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rounds', filter: `id=eq.${roundId}` }, p => {
        if ((p.new as { status?: string }).status === 'complete') setParty(x => ({ ...x, complete: true }));
      })
      .subscribe();
    return () => { cancelled = true; supabase.removeChannel(ch); };
  }, [roundId, userId, attempt, countMembers]);

  const join = useCallback(async () => {
    if (!userId) return false;
    const { error } = await supabase.from('watch_party_members')
      .upsert({ round_id: roundId, profile_id: userId, left_at: null }, { onConflict: 'round_id,profile_id' });
    if (!error) setParty(p => ({ ...p, member: true }));
    return !error;
  }, [roundId, userId]);

  const leave = useCallback(async () => {
    if (!userId) return false;
    const { error } = await supabase.from('watch_party_members')
      .update({ left_at: new Date().toISOString() }).eq('round_id', roundId).eq('profile_id', userId);
    if (!error) setParty(p => ({ ...p, member: false }));
    return !error;
  }, [roundId, userId]);

  // Join on arrival when allowed, once (leaving must stick).
  useEffect(() => {
    if (party.loading || autoJoined.current || !party.eligible || party.member || party.complete) return;
    autoJoined.current = true;
    join();
  }, [party, join]);

  return { ...party, join, leave, retry: () => setAttempt(a => a + 1) };
}

export function useWatchChat(roundId: string, userId: string | null, member: boolean) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sending, setSending] = useState(false);

  const fetch = useCallback(async () => {
    const { data, error } = await supabase.rpc('get_watch_party_messages', { p_round_id: roundId });
    if (!error) setMessages(mapMessages(data));
  }, [roundId]);

  useEffect(() => {
    fetch();
    const ch = supabase.channel(uniqueChannelName(`watch_party_chat:${roundId}`))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'watch_party_messages', filter: `round_id=eq.${roundId}` }, () => { fetch(); })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'watch_party_messages', filter: `round_id=eq.${roundId}` }, () => { fetch(); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [fetch, member, roundId]); // joining makes messages readable: fetch again

  const send = useCallback(async (body: string, complete: boolean) => {
    if (!userId || !body.trim()) return false;
    setSending(true);
    const { error } = await supabase.from('watch_party_messages')
      .insert({ round_id: roundId, author_id: userId, body: body.trim(), is_post_reveal: complete });
    setSending(false);
    if (!error) fetch();
    return !error;
  }, [roundId, userId, fetch]);

  return { messages, sending, send };
}
