import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Text } from '../../ui';
import { color, font, radius, touch } from '../../theme/tokens';

export function Avatar({ name, size = 40 }: { name: string | null; size?: number }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.avatar, { width: size, height: size, borderRadius: size * 0.32 }]}>
      <Text allowFontScaling={false} style={{ fontFamily: font.extrabold, color: color.forest, fontSize: size * 0.4, lineHeight: size * 0.52 }}>
        {(name?.trim() || '?').charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

/** Avatar + name + second line, with actions on the right. The left part opens `onPress`. */
export function PersonRow({ name, sub, onPress, testID, right }: { name: string; sub?: string; onPress?: () => void; testID?: string; right?: ReactNode }) {
  const person = (
    <>
      <Avatar name={name} />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1}>{name}</Text>
        {sub ? <Text variant="caption" muted numberOfLines={1}>{sub}</Text> : null}
      </View>
    </>
  );
  return (
    <View style={styles.row}>
      {onPress ? (
        <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={sub ? `${name}, ${sub}` : name} onPress={onPress} style={styles.rowMain}>{person}</Pressable>
      ) : <View testID={testID} accessible style={styles.rowMain}>{person}</View>}
      {right}
    </View>
  );
}

/** Small 44pt action. */
export function Action({ label, onPress, tone = 'forest', disabled, testID, accessibilityLabel }: {
  label: string; onPress: () => void; tone?: 'forest' | 'muted'; disabled?: boolean; testID?: string; accessibilityLabel?: string;
}) {
  const on = tone === 'forest';
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ disabled: !!disabled }}
      onPress={onPress} disabled={disabled} style={[styles.action, { backgroundColor: on ? color.forest : color.muted }, disabled && { opacity: 0.4 }]}>
      <Text maxFontSizeMultiplier={1.5} style={{ fontFamily: font.bold, fontSize: 14, color: on ? color.onForest : color.ink }}>{label}</Text>
    </Pressable>
  );
}

export function MoreButton({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.more}>
      <Text allowFontScaling={false} style={{ fontSize: 22, color: color.mutedText, lineHeight: 26 }}>⋯</Text>
    </Pressable>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <View accessibilityRole="tablist" style={styles.segments}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable key={o.id} testID={`segment-${o.id}`} accessibilityRole="tab" accessibilityLabel={o.label} accessibilityState={{ selected: on }}
            onPress={() => onChange(o.id)} style={[styles.segment, on && { backgroundColor: color.forest }]}>
            <Text maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: font.semibold, fontSize: 13, color: on ? color.onForest : color.mutedText }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SectionLabel({ children }: { children: string }) {
  return <Text variant="label" accessibilityRole="header" style={{ paddingHorizontal: 4 }}>{children}</Text>;
}

/** Loading / error / empty, in one card. */
export function Notice({ title, body, onRetry }: { title: string; body?: string; onRetry?: () => void }) {
  return (
    <Card style={{ gap: 6 }}>
      <Text>{title}</Text>
      {body ? <Text variant="caption" muted>{body}</Text> : null}
      {onRetry ? <Button label="Try again" variant="muted" onPress={onRetry} /> : null}
    </Card>
  );
}

export function Field({ label, ...input }: TextInputProps & { label: string; testID?: string }) {
  return <TextInput accessibilityLabel={label} placeholderTextColor={color.mutedText} returnKeyType="done" {...input} style={[styles.field, input.style]} />;
}

/** Like ui/Sheet, but scrolls and stays above the keyboard (for sheets with inputs). */
export function FormSheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" />
        <View accessibilityViewIsModal onAccessibilityEscape={onClose} style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text variant="title" accessibilityRole="header" style={{ flex: 1, fontSize: 22, lineHeight: 28 }}>{title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.more}>
              <Text allowFontScaling={false} style={{ fontSize: 22, color: color.mutedText }}>✕</Text>
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10 }} style={{ flexGrow: 0 }}>{children}</ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  avatar: { backgroundColor: color.muted, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 56 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: touch.min },
  action: { minHeight: touch.min, minWidth: touch.min, borderRadius: radius.button, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  more: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
  segments: { flexDirection: 'row', backgroundColor: color.muted, borderRadius: 18, padding: 4, gap: 4 },
  segment: { flex: 1, minHeight: touch.min, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center' },
  field: { minHeight: 48, borderRadius: radius.button, borderWidth: 1, borderColor: color.hairline, backgroundColor: color.surface, paddingHorizontal: 14, fontFamily: font.regular, fontSize: 16, color: color.ink },
  scrim: { flex: 1, backgroundColor: 'rgba(15,31,23,0.45)' },
  sheet: { maxHeight: '85%', backgroundColor: color.ground, borderTopLeftRadius: radius.hero, borderTopRightRadius: radius.hero, padding: 20, gap: 12 },
});
