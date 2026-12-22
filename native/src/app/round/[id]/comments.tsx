import { useLocalSearchParams } from 'expo-router';
import { ThreadScreen } from '../../../features/round-social/ThreadScreen';

export default function RoundCommentsRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ThreadScreen kind="comments" roundId={id} />;
}
