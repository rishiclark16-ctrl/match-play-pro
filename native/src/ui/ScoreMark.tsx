import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Text } from './Text';
import { scoreMarkKind, type ScoreMarkKind } from './scoreMarks';
import { color, font } from '../theme/tokens';

export type { ScoreMarkKind };
type Size = 'lg' | 'md' | 'sm';
const SIZES: Record<Size, { box: number; font: number }> = { lg: { box: 46, font: 28 }, md: { box: 32, font: 16 }, sm: { box: 24, font: 12 } };

/** Draws the mark shape around content: circle = birdie or better (eagle doubled), rounded square = bogey or worse (double+ doubled), bare = par. */
export function ScoreMarkShape({ kind, size = 30, fontSize, children }: { kind: ScoreMarkKind; size?: number; fontSize?: number; children?: ReactNode }) {
  const doubled = kind === 'eagle' || kind === 'double';
  const round = kind === 'eagle' || kind === 'birdie';
  const marked = kind !== 'par';
  const inner = doubled ? size - 8 : size;
  const fs = fontSize ?? Math.round(size * 0.42);
  const innerEl = (
    <View style={{
      width: inner, height: inner, alignItems: 'center', justifyContent: 'center',
      ...(marked ? { borderWidth: 2, borderColor: round ? color.forest : color.ink, backgroundColor: round ? color.limeTint : color.surface, borderRadius: round ? inner / 2 : 8 } : null),
    }}>
      <Text allowFontScaling={false} style={{ fontFamily: font.extrabold, fontSize: fs, lineHeight: fs + 2, color: round ? color.forest : color.ink, fontVariant: ['tabular-nums'] }}>{children}</Text>
    </View>
  );
  if (!doubled) return <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>{innerEl}</View>;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: round ? color.forest : color.ink, borderRadius: round ? size / 2 : 10 }}>
      {innerEl}
    </View>
  );
}

/** A score on a hole. strokes undefined renders the muted dash. */
export function ScoreMark({ strokes, par, size = 'lg' }: { strokes?: number; par: number; size?: Size }) {
  const { box, font: fs } = SIZES[size];
  if (strokes === undefined) {
    return (
      <View style={{ width: box, height: box, alignItems: 'center', justifyContent: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text allowFontScaling={false} style={{ color: color.mutedText, fontSize: fs, lineHeight: fs + 2, fontFamily: font.bold }}>–</Text>
      </View>
    );
  }
  return (
    <View accessible accessibilityLabel={`${strokes}`}>
      <ScoreMarkShape kind={scoreMarkKind(strokes - par)} size={box} fontSize={fs}>{strokes}</ScoreMarkShape>
    </View>
  );
}
