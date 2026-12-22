// /groups/:id/house-game/edit
import { useLocalSearchParams } from 'expo-router';
import { EditScreen } from '../../../../features/builder';

export default function EditHouseGameRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <EditScreen mode={{ kind: 'group', groupId: String(id) }} />;
}
