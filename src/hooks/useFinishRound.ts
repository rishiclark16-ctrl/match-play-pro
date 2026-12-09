import { useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { capture } from '@/lib/posthog';
import { NOT_SCOREKEEPER_MESSAGE } from '@/lib/finishRound';

interface FinishResult { success: boolean; error?: string }

interface UseFinishRoundArgs {
  round: { id: string; courseName: string; holes: number } | null;
  playerCount: number;
  /**
   * Marks the round complete on the server. Shows its own toast on failure
   * (useSupabaseRound.completeRound) and resolves to `{ success }`.
   */
  completeRoundSupabase: () => Promise<FinishResult> | FinishResult | void;
  completeRoundLocal: (roundId: string) => void;
  sendRoundCompletionNotifications: () => Promise<void> | void;
  setShowWinnerModal: (open: boolean) => void;
  /**
   * Whether this user may finish the round: a scorekeeper (creator or promoted),
   * not a spectator. Defaults to true for callers that already gate the UI.
   */
  canFinish?: boolean;
  /**
   * False for a round that only exists on this phone (legacy local rounds): there is
   * nothing to update on the server, so the round is finished locally.
   */
  isServerRound?: boolean;
}

interface UseFinishRoundReturn {
  /** Finishes the round, fires notifications + analytics, navigates to /complete. */
  handleFinishRound: () => Promise<void>;
  /**
   * Same as handleFinishRound but first dismisses the winner-confirmation modal
   * (used by the playoff/winner confirmation flow).
   */
  handleFinishWithWinner: () => Promise<void>;
}

/**
 * Encapsulates the two ways a round can be marked complete from the scorecard:
 *  - direct finish (all holes scored, manual end)
 *  - finish with explicit winner from a playoff/dialog
 *
 * The server write is awaited: only when it succeeds does the round complete
 * locally, notify friends, send the posthog event and open the results page.
 * A player who isn't a scorekeeper is told so instead of nothing happening.
 */
export function useFinishRound({
  round,
  playerCount,
  completeRoundSupabase,
  completeRoundLocal,
  sendRoundCompletionNotifications,
  setShowWinnerModal,
  canFinish = true,
  isServerRound = true,
}: UseFinishRoundArgs): UseFinishRoundReturn {
  const navigate = useNavigate();
  const finishingRef = useRef(false);

  const finish = useCallback(async () => {
    if (!round || finishingRef.current) return;
    if (!canFinish) {
      toast.error(NOT_SCOREKEEPER_MESSAGE);
      return;
    }

    finishingRef.current = true;
    try {
      if (isServerRound) {
        const result = await completeRoundSupabase();
        // completeRound already toasted why; stay on the scorecard.
        if (result && result.success === false) return;
      }

      completeRoundLocal(round.id);
      sendRoundCompletionNotifications();
      capture('round_completed', {
        round_id: round.id,
        course_name: round.courseName,
        holes: round.holes,
        player_count: playerCount,
      });
      navigate(`/round/${round.id}/complete`);
    } finally {
      finishingRef.current = false;
    }
  }, [round, canFinish, isServerRound, completeRoundSupabase, completeRoundLocal, sendRoundCompletionNotifications, playerCount, navigate]);

  const handleFinishRound = useCallback(() => finish(), [finish]);

  const handleFinishWithWinner = useCallback(() => {
    setShowWinnerModal(false);
    return finish();
  }, [finish, setShowWinnerModal]);

  return { handleFinishRound, handleFinishWithWinner };
}
