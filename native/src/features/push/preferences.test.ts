import { describe, expect, it } from 'bun:test';
import { DEFAULT_NOTIFICATION_PREFERENCES, NOTIFICATION_OPTIONS, mergePreferences } from './preferences';

describe('notification preferences', () => {
  it('defaults everything on', () => {
    expect(mergePreferences(null)).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);
  });
  it('keeps stored booleans and ignores junk', () => {
    const p = mergePreferences({ weeklyRecap: false, holeInOne: 'no', extra: true });
    expect(p.weeklyRecap).toBe(false);
    expect(p.holeInOne).toBe(true);
    expect('extra' in p).toBe(false);
  });
  it('every option is a real key', () => {
    for (const o of NOTIFICATION_OPTIONS) expect(o.key in DEFAULT_NOTIFICATION_PREFERENCES).toBe(true);
  });
});
