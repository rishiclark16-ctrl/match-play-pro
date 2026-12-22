import type { ReactNode } from 'react';
import { View, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { color, radius } from '../theme/tokens';

/** Forest hero card, radius 28. One per screen. Children use onForest colours. */
export function HeroCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.hero, style]}>{children}</View>;
}
/** Sub-tile inside a hero; `lime` makes it the hot number. */
export function HeroTile({ children, lime, style }: { children: ReactNode; lime?: boolean; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.tile, lime && { backgroundColor: color.lime }, style]}>{children}</View>;
}
const styles = StyleSheet.create({
  hero: { backgroundColor: color.forest, borderRadius: radius.hero, padding: 20, gap: 4 },
  tile: { backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: radius.button, padding: 12, gap: 2 },
});
