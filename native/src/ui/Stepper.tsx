import { Pressable, View, StyleSheet } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Text } from './Text';
import { color, font, radius, touch } from '../theme/tokens';

interface Props {
  onDecrement: () => void; onIncrement: () => void;
  decrementLabel?: string; incrementLabel?: string;
  disableDecrement?: boolean; disableIncrement?: boolean;
  decrementTestID?: string; incrementTestID?: string;
}

/** "−" (muted) and "+" (forest), 46pt each, radius 14. */
export function Stepper({ onDecrement, onIncrement, decrementLabel = 'Decrease', incrementLabel = 'Increase', disableDecrement, disableIncrement, decrementTestID, incrementTestID }: Props) {
  const tap = (fn: () => void) => () => { Haptics.selectionAsync().catch(() => {}); fn(); };
  return (
    <View style={styles.row}>
      <Pressable testID={decrementTestID} accessibilityRole="button" accessibilityLabel={decrementLabel} disabled={disableDecrement} onPress={tap(onDecrement)}
        style={({ pressed }) => [styles.btn, { backgroundColor: color.muted }, pressed && { opacity: 0.7 }, disableDecrement && { opacity: 0.4 }]}>
        <Text allowFontScaling={false} style={{ fontFamily: font.bold, fontSize: 24, lineHeight: 28, color: color.ink }}>−</Text>
      </Pressable>
      <Pressable testID={incrementTestID} accessibilityRole="button" accessibilityLabel={incrementLabel} disabled={disableIncrement} onPress={tap(onIncrement)}
        style={({ pressed }) => [styles.btn, { backgroundColor: color.forest }, pressed && { opacity: 0.8 }, disableIncrement && { opacity: 0.4 }]}>
        <Text allowFontScaling={false} style={{ fontFamily: font.bold, fontSize: 24, lineHeight: 28, color: color.onForest }}>+</Text>
      </Pressable>
    </View>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  btn: { width: touch.stepper, height: touch.stepper, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center' },
});
