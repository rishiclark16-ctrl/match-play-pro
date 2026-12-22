import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../ui';
import { color, font, touch } from '../../theme/tokens';
import { TEE_OPTIONS } from './model';

/** Preferred tees; tapping the selected one clears it. */
export function TeePicker({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  return (
    <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel="Preferred tees">
      {TEE_OPTIONS.map(t => {
        const active = value === t.value;
        return (
          <Pressable key={t.value} testID={`profile-tee-${t.value}`} accessibilityRole="radio" accessibilityLabel={`${t.label} tees`}
            accessibilityState={{ checked: active }} onPress={() => onChange(active ? null : t.value)}
            style={[styles.chip, active && { backgroundColor: color.forest }]}>
            <View style={[styles.dot, { backgroundColor: t.dot }]} />
            <Text style={{ fontFamily: font.semibold, fontSize: 14, color: active ? color.onForest : color.ink }}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { minHeight: touch.min, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 10, paddingRight: 14, borderRadius: 999, backgroundColor: color.muted },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: color.hairline },
});
