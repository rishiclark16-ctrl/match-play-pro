import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const navigateMock = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => navigateMock,
}));

const captureMock = vi.fn();
vi.mock('@/lib/posthog', () => ({
  capture: (...args: unknown[]) => captureMock(...args),
}));

import { toast } from 'sonner';
import { useFinishRound } from './useFinishRound';

const baseRound = { id: 'round-42', courseName: 'Pebble Beach', holes: 18 };

describe('useFinishRound', () => {
  let completeRoundSupabase: ReturnType<typeof vi.fn>;
  let completeRoundLocal: ReturnType<typeof vi.fn>;
  let sendRoundCompletionNotifications: ReturnType<typeof vi.fn>;
  let setShowWinnerModal: ReturnType<typeof vi.fn>;

  let toastError: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    navigateMock.mockReset();
    captureMock.mockReset();
    toastError?.mockRestore();
    toastError = vi.spyOn(toast, 'error').mockImplementation(() => 'id');
    completeRoundSupabase = vi.fn().mockResolvedValue({ success: true });
    completeRoundLocal = vi.fn();
    sendRoundCompletionNotifications = vi.fn();
    setShowWinnerModal = vi.fn();
  });

  type Args = Parameters<typeof useFinishRound>[0];
  const render = (overrides: Partial<Args> = {}) =>
    renderHook(() =>
      useFinishRound({
        round: baseRound,
        playerCount: 4,
        completeRoundSupabase,
        completeRoundLocal,
        sendRoundCompletionNotifications,
        setShowWinnerModal,
        ...overrides,
      } as unknown as Args),
    );

  it('handleFinishRound is a no-op when round is null', async () => {
    const { result } = render({ round: null, playerCount: 4 });

    await act(async () => {
      await result.current.handleFinishRound();
    });

    expect(completeRoundSupabase).not.toHaveBeenCalled();
    expect(completeRoundLocal).not.toHaveBeenCalled();
    expect(sendRoundCompletionNotifications).not.toHaveBeenCalled();
    expect(captureMock).not.toHaveBeenCalled();
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it('handleFinishWithWinner is a no-op (apart from closing the modal) when round is null', async () => {
    const { result } = render({ round: null, playerCount: 4 });

    await act(async () => {
      await result.current.handleFinishWithWinner();
    });

    expect(setShowWinnerModal).toHaveBeenCalledWith(false);
    expect(completeRoundSupabase).not.toHaveBeenCalled();
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it('handleFinishRound completes the round, fires notifications, captures analytics, and navigates', async () => {
    const { result } = render({ round: baseRound, playerCount: 3 });

    await act(async () => {
      await result.current.handleFinishRound();
    });

    expect(completeRoundSupabase).toHaveBeenCalledTimes(1);
    expect(completeRoundLocal).toHaveBeenCalledWith('round-42');
    expect(sendRoundCompletionNotifications).toHaveBeenCalledTimes(1);
    expect(captureMock).toHaveBeenCalledWith('round_completed', {
      round_id: 'round-42',
      course_name: 'Pebble Beach',
      holes: 18,
      player_count: 3,
    });
    expect(navigateMock).toHaveBeenCalledWith('/round/round-42/complete');
    // Winner-modal flow not used in plain finish
    expect(setShowWinnerModal).not.toHaveBeenCalled();
  });

  it('handleFinishWithWinner closes the winner modal first, then runs the finish flow', async () => {
    const { result } = render({ round: baseRound, playerCount: 2 });

    await act(async () => {
      await result.current.handleFinishWithWinner();
    });

    expect(setShowWinnerModal).toHaveBeenCalledWith(false);
    expect(setShowWinnerModal).toHaveBeenCalledTimes(1);

    expect(completeRoundSupabase).toHaveBeenCalledTimes(1);
    expect(completeRoundLocal).toHaveBeenCalledWith('round-42');
    expect(sendRoundCompletionNotifications).toHaveBeenCalledTimes(1);
    expect(captureMock).toHaveBeenCalledWith('round_completed', {
      round_id: 'round-42',
      course_name: 'Pebble Beach',
      holes: 18,
      player_count: 2,
    });
    expect(navigateMock).toHaveBeenCalledWith('/round/round-42/complete');
  });
  it('stays on the scorecard when the server refuses or fails (no silent navigation)', async () => {
    completeRoundSupabase.mockResolvedValue({ success: false, error: 'Only the scorekeeper can finish the round' });
    const { result } = render();

    await act(async () => {
      await result.current.handleFinishRound();
    });

    expect(completeRoundSupabase).toHaveBeenCalledTimes(1);
    expect(completeRoundLocal).not.toHaveBeenCalled();
    expect(sendRoundCompletionNotifications).not.toHaveBeenCalled();
    expect(captureMock).not.toHaveBeenCalled();
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it('tells a player who is not a scorekeeper, and never calls the server', async () => {
    const { result } = render({ canFinish: false });

    await act(async () => {
      await result.current.handleFinishRound();
    });

    expect(toastError).toHaveBeenCalledWith('Only the scorekeeper can finish the round');
    expect(completeRoundSupabase).not.toHaveBeenCalled();
    expect(completeRoundLocal).not.toHaveBeenCalled();
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it('finishes a phone-only round locally without a server call', async () => {
    const { result } = render({ isServerRound: false });

    await act(async () => {
      await result.current.handleFinishRound();
    });

    expect(completeRoundSupabase).not.toHaveBeenCalled();
    expect(completeRoundLocal).toHaveBeenCalledWith('round-42');
    expect(navigateMock).toHaveBeenCalledWith('/round/round-42/complete');
  });

  it('ignores a second tap while the first finish is still saving', async () => {
    let resolve: (v: { success: boolean }) => void = () => {};
    completeRoundSupabase.mockReturnValue(new Promise(r => { resolve = r; }));
    const { result } = render();

    let first: Promise<void> = Promise.resolve();
    await act(async () => {
      first = result.current.handleFinishRound();
      await result.current.handleFinishRound();
    });
    await act(async () => {
      resolve({ success: true });
      await first;
    });

    expect(completeRoundSupabase).toHaveBeenCalledTimes(1);
    expect(navigateMock).toHaveBeenCalledTimes(1);
  });
});
