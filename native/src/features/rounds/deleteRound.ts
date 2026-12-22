/**
 * Delete a round (creator only, as RLS and the web Home card). Players, scores,
 * presses and side bets go with it (ON DELETE CASCADE), so one statement is atomic.
 */
import { Alert } from 'react-native';
import { supabase } from '../../supabase';
import { roundsChanged } from '../../data/roundEvents';

export async function deleteRound(roundId: string, userId: string): Promise<boolean> {
  // RLS turns "not allowed" into zero rows, not an error: ask for the deleted row back.
  const { data, error } = await supabase.from('rounds').delete().eq('id', roundId).eq('created_by', userId).select('id');
  if (error || !data?.length) return false;
  roundsChanged();
  return true;
}

/** Asks first; `done` runs only when the round is gone. */
export function confirmDeleteRound(roundId: string, userId: string, courseName: string, done: () => void) {
  Alert.alert('Delete this round?', `${courseName} and all its scores will be removed for everyone.`, [
    { text: 'Keep it', style: 'cancel' },
    {
      text: 'Delete', style: 'destructive',
      onPress: () => {
        deleteRound(roundId, userId).catch(() => false).then(ok => {
          if (ok) done();
          else Alert.alert("Couldn't delete the round", 'Check your connection and try again.');
        });
      },
    },
  ]);
}
