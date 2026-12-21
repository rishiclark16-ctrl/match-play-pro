/**
 * Contracts between the data layer (src/data) and screens (src/features).
 * Screens depend only on these types; the data agent implements them.
 * Change only with the orchestrator's OK.
 */
import type { Round, Player, Score, Press, PropBet } from '../engine';

export interface RoundData {
  round: Round;
  /** Seat order (orderIndex). */
  players: Player[];
  scores: Score[];
  presses: Press[];
  propBets: PropBet[];
  /** Can the signed-in user enter scores (creator or scorekeeper)? */
  canScore: boolean;
}

export type LoadState<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string; retry: () => void }
  | { status: 'ready'; data: T; /** true while showing cached data with no connection */ stale: boolean };

export interface UseRound {
  state: LoadState<RoundData>;
  /** Optimistic: updates `state` at once, saves in the background, queues offline. strokes null = clear. */
  setScore: (playerId: string, holeNumber: number, strokes: number | null) => void;
  /** Scores saved on this phone but not yet on the server. */
  pendingCount: number;
}

export interface RoundSummary {
  id: string; courseName: string; status: 'active' | 'complete' | string;
  createdAt: string; holes: number; playerNames: string[]; thru: number;
}

export interface AuthState {
  status: 'loading' | 'signed_out' | 'signed_in';
  userId: string | null;
  signInWithPassword: (email: string, password: string) => Promise<{ error: string | null }>;
  signInWithApple: () => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
}
