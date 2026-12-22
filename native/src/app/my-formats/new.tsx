// /my-formats/new?prefill=…&returnTo=…: build a personal format with the AI Game Builder.
import { useLocalSearchParams } from 'expo-router';
import { BuilderScreen } from '../../features/builder';

export default function NewFormatRoute() {
  const { prefill, returnTo } = useLocalSearchParams<{ prefill?: string; returnTo?: string }>();
  return <BuilderScreen mode={{ kind: 'personal' }} prefill={prefill} returnTo={returnTo} />;
}
