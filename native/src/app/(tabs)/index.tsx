import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from '../../ui/Text';
import { Card } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { Button } from '../../ui/Button';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { color, space } from '../../theme/tokens';

// Placeholder rounds; the data agent replaces this with the live list.
const ROUNDS = [{ id: 'demo', name: 'Sonoma GC', meta: 'Thru 7 · 4 players' }];

export default function Home() {
  const router = useRouter();
  return (
    <View style={{ flex: 1, backgroundColor: color.ground }}>
      <ScreenHeader title="Rounds" />
      <ScrollView contentContainerStyle={{ padding: space.gutter, gap: space.row }}>
        {ROUNDS.map(r => (
          <Card key={r.id} onPress={() => router.push({ pathname: '/round/[id]', params: { id: r.id } })} accessibilityLabel={`Open ${r.name}`}>
            <Text variant="body">{r.name}</Text>
            <Text variant="caption" muted>{r.meta}</Text>
            <View style={{ flexDirection: 'row', marginTop: 8 }}><Chip label="Live" active /></View>
          </Card>
        ))}
        <Button label="Engine check" variant="muted" onPress={() => router.push('/engine-check')} />
        <Button label="UI kit" variant="muted" onPress={() => router.push('/dev/ui')} />
      </ScrollView>
    </View>
  );
}
