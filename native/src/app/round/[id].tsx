import { useLocalSearchParams } from 'expo-router';
import { ScorecardScreen, useDemoRound } from '../../features/scorecard';
import { useRound } from '../../data';

/** /round/demo and /round/demo-wolf show the QA foursome offline; any other id loads the real round. */
export default function RoundRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ScorecardScreen roundId={id} useRoundHook={id === 'demo' || id === 'demo-wolf' ? useDemoRound : useRound} />;
}
