import { useLocalSearchParams } from 'expo-router';
import { WatchPartyScreen } from '../../features/watch-party/WatchPartyScreen';

export default function WatchRoute() {
  const { roundId } = useLocalSearchParams<{ roundId: string }>();
  return <WatchPartyScreen roundId={roundId} />;
}
