import type { StyleProp, TextStyle } from 'react-native';
import { Text, type TextVariant } from './Text';
import { formatMoney } from '../engine';
import { moneyColor } from '../theme/tokens';

/** Signed money: won = Forest, owed = loss red, even = Ink. */
export function Money({ amount, variant = 'body', signed = true, cents, tone, style }: {
  amount: number; variant?: TextVariant; signed?: boolean; cents?: 'auto' | 'always'; tone?: string; style?: StyleProp<TextStyle>;
}) {
  return <Text variant={variant} tone={tone ?? moneyColor(amount)} numberOfLines={1} maxFontSizeMultiplier={1.4} style={style}>{formatMoney(amount, { signed, cents })}</Text>;
}
