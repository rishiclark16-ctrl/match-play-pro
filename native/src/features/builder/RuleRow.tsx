/** One rule with an on/off toggle and, when on, its value (stepper or options). */
import { Pressable, View } from 'react-native';
import { Card, Text } from '../../ui';
import { color, font, radius, touch } from '../../theme/tokens';
import type { HouseGamePrimitive, PrimitiveValue } from '@/types/houseGame';
import { stepValue, valueLabel } from './model';

export function RuleRow({ prim, label, description, checked, value, confidence, onToggle, onValue }: {
  prim?: HouseGamePrimitive; label: string; description?: string; checked: boolean; value?: PrimitiveValue;
  confidence?: 'high' | 'medium' | 'low'; onToggle: () => void; onValue?: (v: PrimitiveValue) => void;
}) {
  const id = prim?.id ?? label;
  const shown = value ?? prim?.defaultValue ?? null;
  return (
    <Card testID={`rule-${id}`} style={{ gap: 8 }}>
      <Pressable testID={`rule-toggle-${id}`} accessibilityRole="switch" accessibilityState={{ checked }} accessibilityLabel={label}
        onPress={onToggle} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: touch.min }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: font.bold }}>{label}</Text>
          {description ? <Text variant="caption" muted>{description}</Text> : null}
          {confidence === 'low' ? <Text variant="caption" tone={color.loss}>Not sure about this one. Turn it on if it's right.</Text> : null}
        </View>
        <View style={{ width: 50, height: 30, borderRadius: 15, padding: 3, backgroundColor: checked ? color.forest : color.hairline, alignItems: checked ? 'flex-end' : 'flex-start' }}>
          <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: checked ? color.lime : color.surface }} />
        </View>
      </Pressable>
      {checked && prim && onValue && prim.valueType !== 'none' ? (
        prim.valueType === 'select' ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {(prim.valueConfig?.options ?? []).map(o => (
              <Pressable key={o} accessibilityRole="button" accessibilityState={{ selected: shown === o }} onPress={() => onValue(o)}
                style={{ minHeight: touch.min, paddingHorizontal: 14, justifyContent: 'center', borderRadius: radius.pill, backgroundColor: shown === o ? color.forest : color.muted }}>
                <Text tone={shown === o ? color.onForest : color.ink}>{o}</Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <StepBtn label="−" a11y={`Less ${label}`} onPress={() => onValue(stepValue(prim, shown, -1))} />
            <Text testID={`rule-value-${id}`} style={{ fontFamily: font.bold, fontSize: 18, minWidth: 60, textAlign: 'center' }}>{valueLabel(prim, shown)}</Text>
            <StepBtn label="+" a11y={`More ${label}`} onPress={() => onValue(stepValue(prim, shown, 1))} />
          </View>
        )
      ) : null}
    </Card>
  );
}

function StepBtn({ label, a11y, onPress }: { label: string; a11y: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a11y} onPress={onPress}
      style={{ width: touch.min, height: touch.min, borderRadius: radius.button, backgroundColor: color.muted, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: 22, fontFamily: font.bold }}>{label}</Text>
    </Pressable>
  );
}
