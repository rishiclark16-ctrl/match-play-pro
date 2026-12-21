import { useLocalSearchParams } from 'expo-router';
import { ScorecardScreen } from '../../features/scorecard';

export default function RoundRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ScorecardScreen roundId={id} />;
}
