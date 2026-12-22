import { useLocalSearchParams, useRouter } from 'expo-router';
import { ResultsScreen } from '../../../features/results';
import { useDemoResults } from '../../../features/results/useDemoResults';
import { useRound } from '../../../data';

/** /round/:id/complete: final results + settle-up. "View scorecard" opens the card itself. */
export default function RoundCompleteRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  return (
    <ResultsScreen roundId={id} useRoundHook={id === 'demo' ? useDemoResults : useRound}
      onViewScorecard={() => router.push({ pathname: '/round/[id]', params: { id, card: '1' } })} />
  );
}
