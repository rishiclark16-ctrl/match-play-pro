import { Pressable, Switch, StyleSheet } from 'react-native';
import { Text } from './Text';
import { color, font, touch } from '../theme/tokens';

interface Props { label: string; value: boolean; onValueChange: (v: boolean) => void; disabled?: boolean; accessibilityLabel?: string; testID?: string }

/** A setting: the whole 44pt row toggles, and VoiceOver reads one switch with its name. */
export function SwitchRow({ label, value, onValueChange, disabled, accessibilityLabel, testID }: Props) {
  return (
    <Pressable testID={testID} accessibilityRole="switch" accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ checked: value, disabled: !!disabled }} disabled={disabled} onPress={() => onValueChange(!value)} style={styles.row}>
      <Text style={{ flex: 1, fontFamily: font.regular, fontSize: 15, color: disabled ? color.mutedText : color.ink }}>{label}</Text>
      <Switch accessibilityLabel={accessibilityLabel ?? label} value={value} disabled={disabled} onValueChange={onValueChange} trackColor={{ true: color.forest }} />
    </Pressable>
  );
}
const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: touch.min } });
