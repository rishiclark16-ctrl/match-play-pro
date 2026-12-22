import { useCallback } from 'react';
import { Alert } from 'react-native';
import { supabase } from '../../supabase';
import { useAuth } from '../../data';
import { usePaywall, useSubscription } from '../subscription';
import { addFriendByCode } from './addFriend';

/** Returns `add(code)`; says what happened. `ready` waits for the signed-in user and their plan. */
export function useAddFriend() {
  const { userId } = useAuth();
  const paywall = usePaywall();
  const { limits, loading } = useSubscription();
  const add = useCallback(async (code: string): Promise<boolean> => {
    if (!userId) return false;
    const r = await addFriendByCode(supabase, userId, code, limits.maxFriends);
    if (r.atLimit) paywall.open('Unlimited friends');
    else Alert.alert(r.success ? 'Friend request sent!' : (r.error ?? 'Failed to send request'));
    return r.success;
  }, [userId, limits.maxFriends, paywall]);
  return { add, ready: !!userId && !loading };
}
