import { describe, it, expect } from 'vitest';
import { readVisibleArea } from './useVisualViewport';

describe('readVisibleArea', () => {
  it('no keyboard: the whole screen', () => {
    expect(readVisibleArea({ height: 844, offsetTop: 0 }, 844)).toEqual({ height: 844, offsetTop: 0, keyboardOpen: false });
  });
  it('keyboard up: the part above it', () => {
    expect(readVisibleArea({ height: 508, offsetTop: 0 }, 844)?.keyboardOpen).toBe(true);
  });
  it('a small toolbar change is not a keyboard', () => {
    expect(readVisibleArea({ height: 800, offsetTop: 0 }, 844)?.keyboardOpen).toBe(false);
  });
  it('no visualViewport support', () => {
    expect(readVisibleArea(null, 844)).toBeNull();
  });
});
