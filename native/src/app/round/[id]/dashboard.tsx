import { useLocalSearchParams } from 'expo-router';
import { DashboardScreen } from '../../../features/rounds';
import { useDemoResults } from '../../../features/results/useDemoResults';

/** /round/:id/dashboard: finished round scorecard + money (from results or All rounds). */
export default function RoundDashboardRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return id === 'demo' ? <DashboardScreen roundId={id} useRoundHook={useDemoResults} /> : <DashboardScreen roundId={id} />;
}
