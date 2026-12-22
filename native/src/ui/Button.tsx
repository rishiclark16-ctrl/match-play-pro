import { Pressable, ActivityIndicator, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Text } from './Text';
import { color, font, radius, touch } from '../theme/tokens';

export type ButtonVariant = 'primary' | 'forest' | 'muted' | 'lime';

interface Props {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const BG: Record<ButtonVariant, string> = { primary: color.ink, forest: color.forest, muted: color.muted, lime: color.lime };
const FG: Record<ButtonVariant, string> = { primary: color.onForest, forest: color.onForest, muted: color.ink, lime: color.forest };

/** Primary = Ink 60pt CTA (radius 20). Others are 48pt (radius 14). All >= 44pt. */
export function Button({ label, onPress, variant = 'primary', disabled, loading, accessibilityLabel, style, testID }: Props) {
  const cta = variant === 'primary';
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      disabled={disabled || loading}
      onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); onPress?.(); }}
      style={({ pressed }) => [
        styles.base,
        { backgroundColor: BG[variant], minHeight: cta ? touch.cta : 48, borderRadius: cta ? radius.cta : radius.button },
        pressed && { opacity: 0.85 }, disabled && { opacity: 0.4 }, style,
      ]}
    >
      {loading ? <ActivityIndicator color={FG[variant]} /> : (
        <Text maxFontSizeMultiplier={1.6} style={{ color: FG[variant], fontFamily: font.bold, fontSize: cta ? 18 : 16, textAlign: 'center' }}>{label}</Text>
      )}
    </Pressable>
  );
}
const styles = StyleSheet.create({ base: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 } });
