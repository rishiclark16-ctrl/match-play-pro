import { useLocalSearchParams } from 'expo-router';
import { ThreadScreen } from '../../../features/round-social/ThreadScreen';

export default function RoundChatRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ThreadScreen kind="chat" roundId={id} />;
}
