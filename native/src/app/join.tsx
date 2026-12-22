import { useLocalSearchParams } from 'expo-router';
import { JoinScreen } from '../features/join';

/** matchgolf://join and matchgolf://join?code=X */
export default function JoinRoute() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  return <JoinScreen initialCode={code} />;
}
