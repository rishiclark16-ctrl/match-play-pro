import { useLocalSearchParams } from 'expo-router';
import { LeaderboardScreen } from '../../../features/leaderboard/LeaderboardScreen';
import { useDemoRound } from '../../../features/scorecard';
import { useRound } from '../../../data';

export default function LeaderboardRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <LeaderboardScreen roundId={id} useRoundHook={id === 'demo' ? useDemoRound : useRound} />;
}
