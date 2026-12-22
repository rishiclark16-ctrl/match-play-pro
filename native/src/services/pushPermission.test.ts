import { describe, expect, it } from 'bun:test';
import { toPushPermission } from './pushPermission';

describe('toPushPermission', () => {
  it('keeps iOS answers', () => {
    expect(toPushPermission('ios', 'granted', true)).toBe('granted');
    expect(toPushPermission('ios', 'denied', false)).toBe('denied');
    expect(toPushPermission('ios', 'denied', true)).toBe('denied');
    expect(toPushPermission('ios', 'undetermined', true)).toBe('prompt');
  });
  it('still asks on an Android 13 phone that has not been asked', () => {
    expect(toPushPermission('android', 'denied', true)).toBe('prompt');
    expect(toPushPermission('android', 'denied', false)).toBe('denied');
    expect(toPushPermission('android', 'granted', false)).toBe('granted');
  });
});
