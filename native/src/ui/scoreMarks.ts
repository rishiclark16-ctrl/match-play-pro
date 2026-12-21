/** Mirrors src/lib/scoreMarks.ts (kept local so UI has no web-only imports). */
export type ScoreMarkKind = 'eagle' | 'birdie' | 'par' | 'bogey' | 'double';
export function scoreMarkKind(diffToPar: number): ScoreMarkKind {
  if (diffToPar <= -2) return 'eagle';
  if (diffToPar === -1) return 'birdie';
  if (diffToPar === 0) return 'par';
  if (diffToPar === 1) return 'bogey';
  return 'double';
}
