/**
 * When to ask for an App Store review: the web policy (shouldAskForReview in
 * src/lib/reviewPrompt.ts) with this phone's history in AsyncStorage. Storage and
 * the store sheet are injected so it can be tested.
 */
import { shouldAskForReview } from '@/lib/reviewPrompt';
import { isSoloRound } from '@/lib/soloRound';
import { splitGhostMoney, type NetSettlement } from './engineBits';
import type { RoundData } from '../../data/contracts';

const PROMPTED_KEY = 'match_review_prompt_v1';
const ROUNDS_KEY = 'match_review_rounds_v1';

export interface ReviewStorage { getItem: (k: string) => Promise<string | null>; setItem: (k: string, v: string) => Promise<unknown> }
export interface ReviewStore { isAvailableAsync: () => Promise<boolean>; requestReview: () => Promise<void> }

export interface ReviewCandidate { roundId: string; netWinnings: number; solo: boolean }

/** Null unless this is a finished round the signed-in user played in. */
export function reviewCandidate(data: RoundData, settlements: NetSettlement[], userId: string | null): ReviewCandidate | null {
  if (data.round.status !== 'complete' || !userId) return null;
  const me = data.players.find(p => p.profileId === userId);
  if (!me) return null;
  const ghosts = new Set(data.players.filter(p => p.isGhost).map(p => p.id));
  const netWinnings = splitGhostMoney(settlements, ghosts).realSettlements.reduce(
    (sum, s) => sum + (s.toPlayerId === me.id ? s.amount : 0) - (s.fromPlayerId === me.id ? s.amount : 0), 0);
  return { roundId: data.round.id, netWinnings, solo: isSoloRound(data.round, data.players) };
}

/** Counts a completed round (once per id) and returns how many this phone has seen. */
export async function recordCompletedRound(storage: ReviewStorage, roundId: string): Promise<number> {
  try {
    const ids: string[] = JSON.parse((await storage.getItem(ROUNDS_KEY)) || '[]');
    if (!ids.includes(roundId)) ids.push(roundId);
    await storage.setItem(ROUNDS_KEY, JSON.stringify(ids.slice(-50)));
    return ids.length;
  } catch {
    return 0;
  }
}

/** True if the system review sheet was requested (iOS may still not show it). Never throws. */
export async function askForReview(c: ReviewCandidate, completedRounds: number, storage: ReviewStorage, store: ReviewStore, now = Date.now()) {
  try {
    const last = Number(await storage.getItem(PROMPTED_KEY)) || null;
    if (!shouldAskForReview({ completedRounds, netWinnings: c.netWinnings, isSoloRound: c.solo, lastPromptedAt: last, now })) return false;
    if (!(await store.isAvailableAsync())) return false;
    await storage.setItem(PROMPTED_KEY, String(now));
    await store.requestReview();
    return true;
  } catch {
    return false;
  }
}
