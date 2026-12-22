import { Text as RNText, type TextProps, type TextStyle } from 'react-native';
import { color, font } from '../theme/tokens';

export type TextVariant = 'display' | 'title' | 'score' | 'body' | 'caption' | 'label';

const VARIANTS: Record<TextVariant, TextStyle> = {
  display: { fontFamily: font.extrabold, fontSize: 52, lineHeight: 52, letterSpacing: -2 },
  title: { fontFamily: font.extrabold, fontSize: 28, lineHeight: 34, letterSpacing: -0.6 },
  score: { fontFamily: font.extrabold, fontSize: 30, lineHeight: 36, fontVariant: ['tabular-nums'] },
  body: { fontFamily: font.semibold, fontSize: 16, lineHeight: 22 },
  caption: { fontFamily: font.regular, fontSize: 12, lineHeight: 16 },
  label: { fontFamily: font.semibold, fontSize: 12, lineHeight: 16 },
};

/** Dynamic Type caps for the big numbers and headings; body text scales freely. */
const MAX_SCALE: Partial<Record<TextVariant, number>> = { display: 1.2, score: 1.3, title: 1.5 };

interface Props extends TextProps {
  variant?: TextVariant;
  /** Muted grey-green text. */
  muted?: boolean;
  /** Explicit colour (token value). */
  tone?: string;
}

export function Text({ variant = 'body', muted, tone, style, ...rest }: Props) {
  const isMuted = muted || variant === 'label';
  return (
    <RNText
      maxFontSizeMultiplier={MAX_SCALE[variant]}
      {...rest}
      style={[VARIANTS[variant], { color: tone ?? (isMuted ? color.mutedText : color.ink) }, style]}
    />
  );
}
