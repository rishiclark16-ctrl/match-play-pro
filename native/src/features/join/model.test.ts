import { describe, expect, test } from 'bun:test';
import { cleanCode, isValidCode, parsePending, PENDING_TTL_MS } from './model';

describe('join', () => {
  test('codes', () => {
    expect(cleanCode(' fare-42 x')).toBe('FARE42');
    expect(isValidCode('FARE42')).toBe(true);
    for (const bad of ['FARE4', 'FAREI2', 'FARE01']) expect(isValidCode(bad)).toBe(false);
  });
  test('pending code expires', () => {
    const raw = JSON.stringify({ code: 'FARE42', at: 1000 });
    expect(parsePending(raw, 2000)).toBe('FARE42');
    expect(parsePending(raw, 1000 + PENDING_TTL_MS)).toBe(null);
    expect(parsePending('nope', 0)).toBe(null);
  });
});
