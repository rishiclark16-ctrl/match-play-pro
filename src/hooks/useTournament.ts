import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchRoundTournamentId, fetchTournamentBoard } from '@/lib/tournament/api';
import { cardsFromRounds } from '@/lib/tournament/fromBoard';
import { buildLeaderboard } from '@/lib/tournament/leaderboard';

/** Tournament + live leaderboard across every group. Refreshes every 20 s while open. */
export function useTournament(id: string | undefined) {
  const query = useQuery({
    queryKey: ['tournament', id],
    queryFn: () => fetchTournamentBoard(id!),
    enabled: !!id,
    refetchInterval: 20_000,
    refetchOnWindowFocus: true,
  });
  const board = query.data ?? null;
  const standings = useMemo(() => {
    if (!board) return [];
    const { tournament: t } = board;
    return buildLeaderboard(cardsFromRounds(board.rounds, board.players, board.scores), {
      format: t.format, entryFee: t.entryFee, payouts: t.payouts,
    });
  }, [board]);
  return { board, standings, isLoading: query.isLoading, error: query.error, refetch: query.refetch };
}

/** The tournament this round is part of, for a link from the round's leaderboard. */
export function useRoundTournamentId(roundId: string | undefined) {
  const { data } = useQuery({
    queryKey: ['round-tournament', roundId],
    queryFn: () => fetchRoundTournamentId(roundId!),
    enabled: !!roundId,
    staleTime: 60_000,
  });
  return data ?? null;
}
