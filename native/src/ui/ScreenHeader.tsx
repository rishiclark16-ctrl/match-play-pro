import type { ReactNode } from 'react';
import { Pressable, View, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { color, space, touch } from '../theme/tokens';

interface Props { title: string; subtitle?: string; back?: boolean; right?: ReactNode }

/** Page header; top padding follows the safe area (Dynamic Island). Back falls back to Home. */
export function ScreenHeader({ title, subtitle, back, right }: Props) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <View style={[styles.row, { paddingTop: Math.max(insets.top, 20) + 8 }]}>
      {back ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={goBack} style={styles.back}>
          <Text allowFontScaling={false} style={{ fontSize: 26, lineHeight: 30, color: color.forest }}>‹</Text>
        </Pressable>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text variant="title" accessibilityRole="header" numberOfLines={1}>{title}</Text>
        {subtitle ? <Text variant="caption" muted>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.gutter, paddingBottom: 10, gap: 4 },
  back: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center', marginLeft: -12 },
});
