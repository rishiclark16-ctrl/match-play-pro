import { describe, it, expect } from 'vitest';
import { formatMoney } from './formatMoney';

// Verbatim copies of the formatters this module replaced, kept as the
// reference so the consolidation can't change what any screen shows.

/** games/money.ts signedMoney (live game cards). */
function oldSignedMoney(amount: number): string {
  const abs = Math.abs(amount);
  const body = Number.isInteger(abs) ? `${abs}` : abs.toFixed(2);
  if (amount > 0) return `+$${body}`;
  if (amount < 0) return `−$${body}`;
  return '$0';
}

/** golf/results/resultsFormat.ts formatMoney (results screens). */
function oldResultsMoney(amount: number, { signed = true }: { signed?: boolean } = {}): string {
  const abs = Math.abs(amount);
  const body = Number.isInteger(Math.round(abs * 100) / 100) ? abs.toFixed(0) : abs.toFixed(2);
  if (!signed || amount === 0) return `$${body}`;
  return `${amount > 0 ? '+' : '−'}$${body}`;
}

/** lib/games/moneyTracker.ts formatMoney (live money tracker). */
function oldTrackerMoney(amount: number): string {
  const absAmount = Math.abs(amount);
  if (amount >= 0) {
    return `+$${absAmount.toFixed(2)}`;
  }
  return `-$${absAmount.toFixed(2)}`;
}

/** formatAmount in groups/ledger/ledgerHelpers.ts, SettleUpSheet, PlayerLedgerSheet. */
function oldLedgerAmount(amount: number): string {
  const abs = Math.abs(amount);
  return `$${abs.toFixed(2).replace(/\.00$/, '')}`;
}

const REPRESENTATIVE = [
  0, -0, 1, -1, 2, -2, 5, -5, 12.5, -12.5, 3.75, -3.75, 0.25, -0.25, 0.01, -0.01, 0.1, -0.1, 0.99, -0.99,
  14, -14, 28, -28, 33.33, -33.33, 99.99, -99.99, 100, -100, 1234.56, -1234.56, 5000, -5000, 99999.99,
  -99999.99, 1_000_000, -1_000_000,
  // Typical float results of cent arithmetic.
  0.1 + 0.2, -(0.1 + 0.2), 1.1 + 2.2, 19.99 * 3, 10 / 4, -10 / 4, 2 / 3, -2 / 3, 10 / 3, -10 / 3,
];

/** Every whole-cent amount from -$1,000 to +$1,000, built the way money code builds them. */
function everyCent(): number[] {
  const out: number[] = [];
  for (let c = -100_000; c <= 100_000; c++) out.push(c / 100);
  return out;
}

describe('formatMoney matches every formatter it replaced', () => {
  it('representative values', () => {
    for (const v of REPRESENTATIVE) {
      expect(formatMoney(v)).toBe(oldResultsMoney(v));
      expect(formatMoney(v, { signed: false })).toBe(oldResultsMoney(v, { signed: false }));
      expect(formatMoney(v, { cents: 'always' })).toBe(oldTrackerMoney(v));
      expect(formatMoney(v, { signed: false })).toBe(oldLedgerAmount(v));
    }
  });

  it('game-card style (signedMoney) on representative values', () => {
    for (const v of REPRESENTATIVE) {
      // Thirds and other non-cent values were never whole, so both show cents.
      expect(formatMoney(v)).toBe(oldSignedMoney(v));
    }
  });

  it('every whole-cent amount, all four styles', () => {
    for (const v of everyCent()) {
      const signed = formatMoney(v);
      if (signed !== oldSignedMoney(v) || signed !== oldResultsMoney(v)) throw new Error(`signed ${v}: ${signed}`);
      const unsigned = formatMoney(v, { signed: false });
      if (unsigned !== oldResultsMoney(v, { signed: false }) || unsigned !== oldLedgerAmount(v)) {
        throw new Error(`unsigned ${v}: ${unsigned}`);
      }
      if (formatMoney(v, { cents: 'always' }) !== oldTrackerMoney(v)) throw new Error(`tracker ${v}`);
    }
  });

  it('known outputs', () => {
    expect(formatMoney(28)).toBe('+$28');
    expect(formatMoney(-28)).toBe('−$28');
    expect(formatMoney(0)).toBe('$0');
    expect(formatMoney(12.5)).toBe('+$12.50');
    expect(formatMoney(-12.5, { signed: false })).toBe('$12.50');
    expect(formatMoney(0, { cents: 'always' })).toBe('+$0.00');
    expect(formatMoney(-3.75, { cents: 'always' })).toBe('-$3.75');
    expect(formatMoney(10, { cents: 'always' })).toBe('+$10.00');
  });
});
