import { useLocalSearchParams } from 'expo-router';
import { GroupScreen } from '../../features/social';

export default function GroupRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <GroupScreen id={String(id)} />;
}
