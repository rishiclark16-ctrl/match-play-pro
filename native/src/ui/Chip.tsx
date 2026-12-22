import { Pressable, View, StyleSheet } from 'react-native';
import { Text } from './Text';
import { color, font, touch } from '../theme/tokens';

interface Props { label: string; active?: boolean; onPress?: () => void }

/** Muted pill; active = Forest with white text. Pressable chips get a 44pt hit area. */
export function Chip({ label, active, onPress }: Props) {
  const pill = (
    <View style={[styles.pill, active && { backgroundColor: color.forest }]}>
      <Text style={{ fontFamily: font.semibold, fontSize: 13, color: active ? color.onForest : color.ink }}>{label}</Text>
    </View>
  );
  if (!onPress) return pill;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!active }}
      onPress={onPress} style={{ minHeight: touch.min, justifyContent: 'center' }}>
      {pill}
    </Pressable>
  );
}
const styles = StyleSheet.create({
  pill: { backgroundColor: color.muted, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
});
