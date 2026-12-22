// /groups/:id/house-game/new: build the group's house game (Pro).
import { useLocalSearchParams } from 'expo-router';
import { BuilderScreen } from '../../../../features/builder';

export default function NewHouseGameRoute() {
  const { id, prefill } = useLocalSearchParams<{ id: string; prefill?: string }>();
  return <BuilderScreen mode={{ kind: 'group', groupId: String(id) }} prefill={prefill} />;
}
