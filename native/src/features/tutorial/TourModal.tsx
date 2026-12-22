import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Button, Text } from '../../ui';
import { color, radius, space, touch } from '../../theme/tokens';
import { useReduceMotion } from '../auth/useReduceMotion';
import type { TourStep } from './copy';

/** A stepped card over a scrim. Skip and ✕ close it; `onClose` also runs after the last step. */
export function TourModal({ visible, steps, lastLabel, onClose }: {
  visible: boolean; steps: TourStep[]; lastLabel: string; onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const [index, setIndex] = useState(0);
  if (!visible) return null;
  const step = steps[Math.min(index, steps.length - 1)];
  const last = index >= steps.length - 1;
  const next = () => {
    Haptics.selectionAsync().catch(() => {});
    if (last) onClose(); else setIndex(index + 1);
  };
  return (
    <Modal visible transparent animationType={reduce === false ? 'fade' : 'none'} onRequestClose={onClose}>
      <View testID="tour" accessibilityViewIsModal style={styles.scrim}>
        <Pressable testID="tour-close" accessibilityRole="button" accessibilityLabel="Close tour" onPress={onClose}
          style={[styles.close, { top: Math.max(insets.top, 20) + 8 }]}>
          <Text tone={color.onForest} style={{ fontSize: 20 }}>✕</Text>
        </Pressable>
        <View style={[styles.wrap, { paddingTop: Math.max(insets.top, 20) + 60, paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
          <ScrollView style={styles.card} contentContainerStyle={{ padding: 24, gap: 10 }}>
            <Text style={{ fontSize: 34, lineHeight: 42 }} accessibilityElementsHidden importantForAccessibility="no">{step.emoji}</Text>
            <Text variant="title" accessibilityRole="header">{step.title}</Text>
            <Text variant="body" muted>{step.body}</Text>
            {step.examples ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {step.examples.map(e => <View key={e} style={styles.example}><Text variant="caption">{e}</Text></View>)}
              </View>
            ) : null}
            {step.note ? <Text variant="caption" muted>{step.note}</Text> : null}
            <View style={styles.dots} accessible accessibilityLabel={`Step ${index + 1} of ${steps.length}`}>
              {steps.map((s, i) => <View key={s.title} style={[styles.dot, i === index && { width: 24, backgroundColor: color.forest }]} />)}
            </View>
          </ScrollView>
          <Button testID="tour-next" label={last ? lastLabel : 'Next'} onPress={next} />
          <View style={styles.row}>
            {index > 0 ? (
              <Pressable testID="tour-back" accessibilityRole="button" style={styles.link} onPress={() => setIndex(index - 1)}>
                <Text tone={color.onForest}>Back</Text>
              </Pressable>
            ) : <View />}
            <Pressable testID="tour-skip" accessibilityRole="button" accessibilityLabel="Skip tour" style={styles.link} onPress={onClose}>
              <Text tone={color.onForest}>Skip</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(15,31,23,0.75)' },
  close: { position: 'absolute', right: space.gutter, width: touch.min, height: touch.min, borderRadius: 999, zIndex: 1,
    alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.15)' },
  wrap: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: space.gutter, gap: 10 },
  card: { flexGrow: 0, flexShrink: 1, backgroundColor: color.surface, borderRadius: radius.hero },
  example: { backgroundColor: color.muted, borderRadius: radius.button, paddingHorizontal: 10, paddingVertical: 6 },
  dots: { flexDirection: 'row', gap: 6, marginTop: 6 },
  dot: { height: 6, width: 8, borderRadius: 3, backgroundColor: color.hairline },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  link: { minHeight: touch.min, minWidth: touch.min, justifyContent: 'center', alignItems: 'center' },
});
