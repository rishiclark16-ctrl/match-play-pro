import { describe, expect, test } from 'bun:test';
import { cleanCode, dollars, parseFee, payoutLines, standingRow } from './model';
import type { Standing } from '@/lib/tournament/types';

const s: Standing = { entrantKey: 'u:a', name: 'Ann', position: 'T1', place: 1, holesPlayed: 9, gross: 40, net: 35, toPar: -1, points: 19, rankValue: -1, payout: 22.5 };

describe('tournament model', () => {
  test('cleans codes and fees', () => {
    expect(cleanCode('ab-12 cdxyz')).toBe('AB12CD');
    expect(parseFee('')).toBe(0);
    expect(parseFee('999999')).toBe(10000);
    expect(dollars(45)).toBe('$45');
  });
  test('payout lines', () => {
    expect(payoutLines(160, [0.6, 0.4])).toEqual([{ place: '1st', share: '60%', amount: '$96' }, { place: '2nd', share: '40%', amount: '$64' }]);
    expect(payoutLines(0, [1])[0].amount).toBe(null);
  });
  test('rows per format', () => {
    expect(standingRow(s, 'net')).toEqual({ key: 'u:a', position: 'T1', name: 'Ann', detail: 'Thru 9 · 40 gross · 35 net', value: '-1', under: true, payout: '$22.50' });
    expect(standingRow(s, 'stableford').value).toBe('19');
    expect(standingRow(s, 'gross').detail).toBe('Thru 9 · 40 gross');
    expect(standingRow({ ...s, holesPlayed: 0, position: '', payout: 0 }, 'net')).toEqual({ key: 'u:a', position: '–', name: 'Ann', detail: 'Not started', value: '', under: false, payout: null });
  });
});
