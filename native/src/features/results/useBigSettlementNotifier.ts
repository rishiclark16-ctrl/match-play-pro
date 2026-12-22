import { useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { RoundData } from '../../data/contracts';
import { sendPush } from '../scorecard/roundWrites';
import { notifyBigSettlementOnce } from './bigSettlement';
import type { Results } from './model';

/**
 * Only a scorekeeper's phone sends, only for a finished round on fresh (not cached)
 * data. Demo rounds send nothing.
 */
export function useBigSettlementNotifier(data: RoundData | null, results: Results | null, stale: boolean): void {
  useEffect(() => {
    if (!data || !results || stale || !data.canScore) return;
    if (data.round.status !== 'complete' || data.round.id.startsWith('demo')) return;
    void notifyBigSettlementOnce(data.round.id, data.players, results.settlements, AsyncStorage, sendPush);
  }, [data, results, stale]);
}
