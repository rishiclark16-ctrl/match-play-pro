import { ScrollView, View } from 'react-native';
import { runGoldenRounds } from '../engine/goldenRounds';
import { Text } from '../ui/Text';
import { ScreenHeader } from '../ui/ScreenHeader';
import { color, space } from '../theme/tokens';

export default function EngineCheck() {
  const results = runGoldenRounds();
  const passed = results.filter(r => r.ok).length;
  return (
    <View style={{ flex: 1, backgroundColor: color.ground }}>
      <ScreenHeader title="Engine check" back />
      <ScrollView contentContainerStyle={{ padding: space.gutter }}>
        <Text variant="body">{passed}/{results.length} golden rounds match</Text>
        {results.map(r => (
          <View key={r.name} style={{ paddingVertical: 8 }}>
            <Text variant="body" style={{ color: r.ok ? color.forest : color.loss }}>{r.ok ? '✓' : '✗'} {r.name}</Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
