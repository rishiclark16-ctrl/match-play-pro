/** The join code a signed-out golfer arrived with, kept until they sign in. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { parsePending } from './model';

const KEY = 'match-pending-join';
export async function savePendingJoin(code: string) {
  try { await AsyncStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() })); } catch { /* best effort */ }
}
/** Reads and forgets the pending code. */
export async function takePendingJoin(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) await AsyncStorage.removeItem(KEY);
    return parsePending(raw, Date.now());
  } catch { return null; }
}
