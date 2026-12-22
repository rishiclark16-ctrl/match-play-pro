// /my-formats/:id/edit
import { useLocalSearchParams } from 'expo-router';
import { EditScreen } from '../../../features/builder';

export default function EditFormatRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <EditScreen mode={{ kind: 'personal' }} formatId={String(id)} />;
}
