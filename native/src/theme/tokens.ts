/** Fairway Day design tokens (docs/design/fairway-day.md is the source of truth). */
export const color = {
  ground: '#FAFAF7', surface: '#FFFFFF', ink: '#0F1F17', forest: '#14532D', lime: '#BEF264',
  limeTint: '#ECFCCB', muted: '#F0F2EC', mutedText: '#5A6B61', hairline: '#E7E9E3',
  onForest: '#FFFFFF', onForestMuted: '#CFE3D6', loss: '#B42318', dash: '#B4BDB7',
} as const;
export const radius = { card: 20, hero: 28, button: 14, pill: 999, cta: 20 } as const;
export const space = { gutter: 20, dense: 14, row: 8, section: 14 } as const;
export const touch = { min: 44, stepper: 46, cta: 60 } as const;
export const font = {
  regular: 'Sora_400Regular', medium: 'Sora_500Medium', semibold: 'Sora_600SemiBold',
  bold: 'Sora_700Bold', extrabold: 'Sora_800ExtraBold',
} as const;
/** Money colour: won = forest, owed = loss, even = ink. */
export const moneyColor = (n: number) => (n > 0.004 ? color.forest : n < -0.004 ? color.loss : color.ink);
