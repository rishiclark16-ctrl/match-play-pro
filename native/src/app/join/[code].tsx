import { useLocalSearchParams } from 'expo-router';
import { JoinScreen } from '../../features/join';

/** matchgolf://join/X */
export default function JoinCodeRoute() {
  const { code } = useLocalSearchParams<{ code: string }>();
  return <JoinScreen initialCode={code} />;
}
