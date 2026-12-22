import { useLocalSearchParams } from 'expo-router';
import { TournamentScreen } from '../../features/tournament/TournamentScreen';

export default function TournamentRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <TournamentScreen id={id} />;
}
