/** On the results screen: ask for a review at most once per visit, after the results land. */
import { useEffect, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as StoreReview from 'expo-store-review';
import { askForReview, recordCompletedRound, type ReviewCandidate } from './review';

export function useReviewPrompt(candidate: ReviewCandidate | null) {
  const done = useRef(false);
  const latest = useRef(candidate);
  latest.current = candidate;
  const roundId = candidate?.roundId ?? null;
  useEffect(() => {
    if (!roundId || done.current) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let live = true;
    void recordCompletedRound(AsyncStorage, roundId).then(count => {
      if (!live) return;
      timer = setTimeout(() => {
        const c = latest.current;
        if (!c || done.current) return;
        done.current = true;
        void askForReview(c, count, AsyncStorage, StoreReview);
      }, 2500);
    });
    return () => { live = false; if (timer) clearTimeout(timer); };
  }, [roundId]);
}
