/** Local scorecard pieces (swap for the shared UI kit at merge). */
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { color, font, radius, touch } from '../../theme/tokens';
import type { MarkKind, PlayerRow } from './model';

export function ScoreMark({ value, kind, size = 52 }: { value: number | null; kind: MarkKind | null; size?: number }) {
  const ring = (inset: number, round: boolean): ViewStyle => ({
    position: 'absolute', top: inset, left: inset, right: inset, bottom: inset,
    borderWidth: 2, borderColor: color.ink, borderRadius: round ? 999 : 6,
  });
  const round = kind === 'birdie' || kind === 'eagle';
  const boxed = kind === 'bogey' || kind === 'double';
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {(round || boxed) && <View style={ring(4, round)} />}
      {(kind === 'eagle' || kind === 'double') && <View style={ring(9, round)} />}
      <Text style={[styles.num, { fontSize: size * 0.5, color: value == null ? color.dash : color.ink }]}>
        {value == null ? '–' : value}
      </Text>
    </View>
  );
}

function StrokeDots({ n }: { n: number }) {
  if (n <= 0) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 4, marginLeft: 6 }} accessibilityLabel={`${n} stroke${n > 1 ? 's' : ''}`}>
      {Array.from({ length: n }, (_, i) => <View key={i} style={styles.dot} />)}
    </View>
  );
}

export function StepButton({ label, glyph, onPress, disabled }: { label: string; glyph: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={disabled} hitSlop={4}
      style={({ pressed }) => [styles.step, pressed && { backgroundColor: color.limeTint }, disabled && { opacity: 0.35 }]}>
      <Text style={styles.stepGlyph}>{glyph}</Text>
    </Pressable>
  );
}

export function PlayerScoreRow({ row, canScore, onStep }: { row: PlayerRow; canScore: boolean; onStep: (d: 1 | -1) => void }) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={styles.name} numberOfLines={1}>{row.name}</Text>
          <StrokeDots n={row.strokes} />
        </View>
        <Text style={styles.sub}>{row.toPar === '–' ? 'No scores yet' : `${row.toPar} thru ${row.thru}`}</Text>
      </View>
      {canScore && <StepButton label={`${row.name} one less`} glyph="−" onPress={() => onStep(-1)} />}
      <View accessible accessibilityLabel={`${row.name} ${row.score ?? 'no score'}`}>
        <ScoreMark value={row.score} kind={row.mark} />
      </View>
      {canScore && <StepButton label={`${row.name} one more`} glyph="+" onPress={() => onStep(1)} />}
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export const styles = StyleSheet.create({
  num: { fontFamily: font.bold, fontWeight: '700', fontVariant: ['tabular-nums'] },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: color.forest },
  step: {
    width: touch.stepper, height: touch.stepper, borderRadius: radius.button, backgroundColor: color.muted,
    alignItems: 'center', justifyContent: 'center',
  },
  stepGlyph: { fontSize: 26, lineHeight: 30, color: color.ink, fontFamily: font.semibold, fontWeight: '600' },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 72, paddingVertical: 10, paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.hairline,
  },
  name: { fontSize: 18, color: color.ink, fontFamily: font.semibold, fontWeight: '600', flexShrink: 1 },
  sub: { fontSize: 14, color: color.mutedText, fontFamily: font.regular, marginTop: 2 },
  card: { backgroundColor: color.surface, borderRadius: radius.card, borderWidth: 1, borderColor: color.hairline, overflow: 'hidden' },
});
