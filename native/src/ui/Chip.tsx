import { Pressable, View, StyleSheet } from 'react-native';
import { Text } from './Text';
import { color, font, touch } from '../theme/tokens';

interface Props {
  label: string; active?: boolean; onPress?: () => void;
  /** Spoken name, when the visible label isn't enough on its own. */
  accessibilityLabel?: string;
}

/** Muted pill; active = Forest with white text. Pressable chips get a 44pt hit area. */
export function Chip({ label, active, onPress, accessibilityLabel }: Props) {
  const pill = (
    <View style={[styles.pill, active && { backgroundColor: color.forest }]}>
      <Text maxFontSizeMultiplier={1.6} style={{ fontFamily: font.semibold, fontSize: 13, color: active ? color.onForest : color.ink }}>{label}</Text>
    </View>
  );
  if (!onPress) return pill;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ selected: !!active }}
      onPress={onPress} style={{ minHeight: touch.min, minWidth: touch.min, justifyContent: 'center', alignItems: 'center' }}>
      {pill}
    </Pressable>
  );
}
const styles = StyleSheet.create({
  pill: { backgroundColor: color.muted, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
});
