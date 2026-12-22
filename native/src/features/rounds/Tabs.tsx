import { Pressable, View } from 'react-native';
import { Text } from '../../ui';
import { color, font, radius, touch } from '../../theme/tokens';

export function Tabs<K extends string>({ tabs, value, onChange }: { tabs: ReadonlyArray<readonly [K, string]>; value: K; onChange: (k: K) => void }) {
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 4, padding: 4, backgroundColor: color.muted, borderRadius: radius.button }}>
      {tabs.map(([k, label]) => {
        const on = k === value;
        return (
          <Pressable key={k} testID={`dashboard-tab-${k}`} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: on }}
            onPress={() => onChange(k)}
            style={{ flex: 1, minHeight: touch.min, alignItems: 'center', justifyContent: 'center', borderRadius: radius.button - 4, backgroundColor: on ? color.forest : 'transparent' }}>
            <Text style={{ fontFamily: font.semibold, fontSize: 14, color: on ? color.onForest : color.ink }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
