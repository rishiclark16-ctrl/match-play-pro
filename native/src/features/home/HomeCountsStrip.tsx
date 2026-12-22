/** Active / Watching / Rounds, as on the web Home. */
import { View } from 'react-native';
import { Text } from '../../ui';
import { color, radius } from '../../theme/tokens';
import type { HomeCounts } from './homeModel';

export function HomeCountsStrip({ counts }: { counts: HomeCounts }) {
  const items = [['Active', counts.active], ['Watching', counts.watching], ['Rounds', counts.rounds]] as const;
  return (
    <View testID="home-counts" style={{ flexDirection: 'row', gap: 8 }}>
      {items.map(([label, value]) => (
        <View key={label} accessible accessibilityLabel={`${label}: ${value}`}
          style={{ flex: 1, backgroundColor: color.muted, borderRadius: radius.card, paddingHorizontal: 14, paddingVertical: 12, gap: 4 }}>
          <Text variant="caption" muted>{label === 'Active' && value > 0 ? '● ' : ''}{label}</Text>
          <Text variant="score">{value}</Text>
        </View>
      ))}
    </View>
  );
}
