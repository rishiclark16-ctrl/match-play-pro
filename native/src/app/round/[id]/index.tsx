import { useCallback, useEffect, useRef } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScorecardScreen, useDemoRound } from '../../../features/scorecard';
import { useRound } from '../../../data';
import type { UseRound } from '../../../data/contracts';

/**
 * /round/demo and /round/demo-wolf show demo rounds offline; any other id loads the real round.
 * A completed round opens on its results unless `?card=1` (from "View scorecard").
 * After Finish round succeeds, go to the results.
 */
export default function RoundRoute() {
  const { id, card } = useLocalSearchParams<{ id: string; card?: string }>();
  const router = useRouter();
  const base = id === 'demo' || id === 'demo-wolf' ? useDemoRound : useRound;
  const went = useRef(false); // finish and the completed-round redirect both land here: go once
  const toResults = useCallback(() => {
    if (went.current) return;
    went.current = true;
    router.replace({ pathname: '/round/[id]/complete', params: { id } });
  }, [router, id]);
  const showCard = card === '1';
  const hook = useCallback((rid: string): UseRound => {
    // eslint-disable-next-line react-hooks/rules-of-hooks -- always called once per render
    const r = base(rid);
    const complete = r.state.status === 'ready' && r.state.data.round.status === 'complete';
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useEffect(() => {
      if (complete && !showCard) toResults();
    }, [complete]);
    return r;
  }, [base, showCard, toResults]);
  return <ScorecardScreen roundId={id} useRoundHook={hook} onFinished={toResults} />;
}
