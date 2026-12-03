/**
 * The one money formatter for display. Nothing here computes money.
 *
 * Default (`cents: 'auto'`): "+$28", "−$28" (true minus), "$0"; whole dollars
 * unless the amount has cents ("+$12.50"). `signed: false` drops the sign
 * ("$28") for amounts whose direction is said elsewhere.
 *
 * `cents: 'always'` is the live money tracker's style: always two decimals,
 * an ASCII minus and a plus on zero ("+$14.00", "-$3.75", "+$0.00").
 */
export interface FormatMoneyOptions {
  signed?: boolean;
  cents?: 'auto' | 'always';
}

export function formatMoney(
  amount: number,
  { signed = true, cents = 'auto' }: FormatMoneyOptions = {},
): string {
  const abs = Math.abs(amount);

  if (cents === 'always') {
    const body = abs.toFixed(2);
    if (!signed) return `$${body}`;
    return `${amount >= 0 ? '+' : '-'}$${body}`;
  }

  const body = Number.isInteger(Math.round(abs * 100) / 100) ? abs.toFixed(0) : abs.toFixed(2);
  if (!signed || amount === 0) return `$${body}`;
  return `${amount > 0 ? '+' : '−'}$${body}`;
}
