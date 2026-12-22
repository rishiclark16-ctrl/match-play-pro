/**
 * Voice scoring: transcript → scores to confirm, using the shared web parser.
 * Pure (no React), so it is unit-tested and the same rules as web apply.
 */
import { parseVoiceInput, type ConfidenceLevel } from '@/lib/voiceParser';

export interface VoicePlayer { id: string; name: string }
export interface VoiceScoreLine { playerId: string; name: string; strokes: number; toPar: number }
export interface VoiceProposal {
  hole: number;
  transcript: string;
  confidence: ConfidenceLevel;
  reason: string;
  lines: VoiceScoreLine[];
  /** Words the parser couldn't place. */
  unrecognized: string[];
  /** Players with no score in what was said. */
  missing: string[];
}

export function proposeScores(transcript: string, players: VoicePlayer[], hole: number, par: number): VoiceProposal {
  const r = parseVoiceInput(transcript, players, par);
  const lines = r.scores.map(s => ({ playerId: s.playerId, name: s.playerName, strokes: s.score, toPar: s.score - par }));
  const have = new Set(lines.map(l => l.playerId));
  return {
    hole, transcript, confidence: lines.length ? r.confidence : 'low', reason: r.confidenceReason,
    lines, unrecognized: r.unrecognized,
    missing: players.filter(p => !have.has(p.id)).map(p => p.name),
  };
}

/** The writes to make once the golfer confirms: one setScore per line. */
export function scoreWrites(p: VoiceProposal): Array<[playerId: string, hole: number, strokes: number]> {
  return p.lines.map(l => [l.playerId, p.hole, l.strokes]);
}

export function confidenceCopy(c: ConfidenceLevel): { title: string; tone: 'ok' | 'check' | 'warn' } {
  if (c === 'high') return { title: 'Got it', tone: 'ok' };
  if (c === 'medium') return { title: 'Check these', tone: 'check' };
  return { title: 'Not sure about this', tone: 'warn' };
}

export function toParLabel(n: number): string {
  return n === 0 ? 'Par' : n === -1 ? 'Birdie' : n === -2 ? 'Eagle' : n <= -3 ? 'Albatross' : n === 1 ? 'Bogey' : n === 2 ? 'Double' : n === 3 ? 'Triple' : `+${n}`;
}

/** /play: a spoken phrase is added to whatever is already typed. */
export function appendTranscript(current: string, spoken: string): string {
  const a = current.trim(), b = spoken.trim();
  if (!b) return current;
  return a ? `${a}${/[.,!?]$/.test(a) ? '' : ','} ${b}` : b;
}
