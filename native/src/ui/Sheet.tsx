import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, View, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { color, radius, touch } from '../theme/tokens';

interface Props { visible: boolean; onClose: () => void; title: string; children: ReactNode }

/** Bottom sheet on a Modal. Title is its accessible name; Close is 44pt. */
export function Sheet({ visible, onClose, title, children }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      {/* Sheets with inputs (stakes, side bets) stay above the keyboard on both platforms. */}
      <KeyboardAvoidingView style={styles.fill} behavior="padding">
        <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" />
        <View accessibilityViewIsModal onAccessibilityEscape={onClose} style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
          <View style={styles.header}>
            <Text variant="title" style={{ fontSize: 22, lineHeight: 28, flex: 1 }} accessibilityRole="header">{title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.close}>
              <Text maxFontSizeMultiplier={1.3} style={{ fontSize: 22, color: color.mutedText }}>✕</Text>
            </Pressable>
          </View>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
const styles = StyleSheet.create({
  fill: { flex: 1 },
  scrim: { flex: 1, backgroundColor: 'rgba(15,31,23,0.45)' },
  sheet: { flexShrink: 1, maxHeight: '90%', backgroundColor: color.ground, borderTopLeftRadius: radius.hero, borderTopRightRadius: radius.hero, padding: 20, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center' },
  close: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
});
