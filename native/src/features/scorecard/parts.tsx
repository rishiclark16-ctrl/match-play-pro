/** Scorecard pieces built on the shared UI kit (native/src/ui). */
import { Pressable, StyleSheet, View } from 'react-native';
import { ScoreMark, Stepper, Text } from '../../ui';
import { color, font } from '../../theme/tokens';
import type { PlayerRow } from './model';

export { Card } from '../../ui';

function StrokeDots({ n }: { n: number }) {
  if (n <= 0) return null;
  return (
    <View accessible style={{ flexDirection: 'row', gap: 4, marginLeft: 6 }} accessibilityLabel={`${n} stroke${n > 1 ? 's' : ''}`}>
      {Array.from({ length: n }, (_, i) => <View key={i} style={styles.dot} />)}
    </View>
  );
}

/** One player on the current hole: name, strokes, score mark, stepper. Long-press the mark to clear. */
export function PlayerScoreRow({ row, par, canScore, onStep, onClear }: {
  row: PlayerRow; par: number; canScore: boolean; onStep: (d: 1 | -1) => void; onClear: () => void;
}) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={styles.name} numberOfLines={1}>{row.name}</Text>
          <StrokeDots n={row.strokes} />
        </View>
        <Text style={styles.sub}>{row.toPar === '–' ? 'No scores yet' : `${row.toPar} thru ${row.thru}`}</Text>
      </View>
      <Pressable
        disabled={!canScore || row.score == null}
        onLongPress={onClear}
        accessible
        accessibilityRole={canScore && row.score != null ? 'button' : 'text'}
        accessibilityLabel={`${row.name} ${row.score ?? 'no score'}`}
        accessibilityHint={canScore && row.score != null ? 'Long press to clear the score' : undefined}
        accessibilityActions={canScore && row.score != null ? [{ name: 'clear', label: 'Clear score' }] : undefined}
        onAccessibilityAction={e => { if (e.nativeEvent.actionName === 'clear') onClear(); }}
        style={{ minWidth: 46, minHeight: 46 }}
      >
        <ScoreMark strokes={row.score ?? undefined} par={par} />
      </Pressable>
      {canScore && (
        <Stepper
          onDecrement={() => onStep(-1)} onIncrement={() => onStep(1)}
          decrementLabel={row.score === 1 ? `Clear ${row.name}'s score` : `${row.name} one less`}
          incrementLabel={`${row.name} one more`}
          disableDecrement={row.score == null}
          decrementTestID="score-decrease" incrementTestID="score-increase"
        />
      )}
    </View>
  );
}

export const styles = StyleSheet.create({
  num: { fontFamily: font.bold, fontWeight: '700', fontVariant: ['tabular-nums'] },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: color.forest },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 72, paddingVertical: 10, paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.hairline,
  },
  name: { fontSize: 18, color: color.ink, fontFamily: font.semibold, fontWeight: '600', flexShrink: 1 },
  sub: { fontSize: 14, color: color.mutedText, fontFamily: font.regular, marginTop: 2 },
});
