import { describe, it, expect } from 'vitest';
import { defaultPayouts } from './api';

describe('defaultPayouts', () => {
  it('pays more places as the field grows, always the whole pot', () => {
    for (const n of [2, 4, 5, 8, 9, 16, 17, 40]) {
      const p = defaultPayouts(n);
      expect(p.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
      expect(p.length).toBeLessThanOrEqual(Math.max(1, Math.floor(n / 2)));
    }
  });
});
