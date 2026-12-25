import type { Score } from '@/types/golf';
import type { TournamentBoard } from './api';

/**
 * What a "scores" broadcast carries (migration 20261222100000). Older triggers sent only
 * {round_id}; those (and round joins, finishes, settings changes) still mean "refetch".
 */
export interface ScoreSignal {
  round_id?: string;
  op?: 'INSERT' | 'UPDATE' | 'DELETE';
  id?: string;
  player_id?: string;
  hole_number?: number;
  strokes?: number;
}

/**
 * Apply one score change to the cached board, so a 20-group field doesn't refetch every
 * group's scores on every putt. Returns null when the change can't be applied locally
 * (unknown player or round, or no score in the message): the caller refetches.
 */
export function patchBoard(board: TournamentBoard, s: ScoreSignal): TournamentBoard | null {
  if (!s.op || !s.player_id || !s.round_id || typeof s.hole_number !== 'number') return null;
  if (!board.players.some(p => p.id === s.player_id && p.roundId === s.round_id)) return null;
  const rest = board.scores.filter(x => !(x.playerId === s.player_id && x.holeNumber === s.hole_number));
  if (s.op === 'DELETE') return rest.length === board.scores.length ? board : { ...board, scores: rest };
  if (typeof s.strokes !== 'number' || !Number.isFinite(s.strokes)) return null;
  const row: Score = { id: s.id ?? `${s.player_id}:${s.hole_number}`, roundId: s.round_id, playerId: s.player_id, holeNumber: s.hole_number, strokes: s.strokes };
  return { ...board, scores: [...rest, row] };
}
