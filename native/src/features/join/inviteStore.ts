/** Whether the invite sheet has been shown for a round on this phone (same rule as src/lib/roundInvite.ts, which uses localStorage). */
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'match-invite-prompted';
async function read(): Promise<string[]> {
  try { return JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]') as string[]; } catch { return []; }
}
export async function invitePrompted(roundId: string): Promise<boolean> { return (await read()).includes(roundId); }
export async function markInvitePrompted(roundId: string): Promise<void> {
  const list = await read();
  if (list.includes(roundId)) return;
  try { await AsyncStorage.setItem(KEY, JSON.stringify([...list, roundId].slice(-50))); } catch { /* may show again, harmless */ }
}
