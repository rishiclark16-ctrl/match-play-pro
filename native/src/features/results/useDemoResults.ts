import { useMemo } from 'react';
import type { UseRound } from '../../data/contracts';
import { demoCompleteData } from '../scorecard/demo';

const done = async () => ({ ok: true as const });

/** The QA foursome, finished (settles Sam +$22). For /round/demo/complete. */
export function useDemoResults(_roundId: string): UseRound {
  const data = useMemo(() => { const d = demoCompleteData(); return { ...d, round: { ...d.round, status: 'complete' as const } }; }, []);
  return { state: { status: 'ready', data, stale: false }, setScore: () => {}, pendingCount: 0, finishRound: done, saveGames: done };
}
