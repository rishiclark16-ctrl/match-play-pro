import { useLocalSearchParams } from 'expo-router';
import { PublicProfileScreen } from '../../features/social';

export default function PublicProfileRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <PublicProfileScreen id={String(id)} />;
}
