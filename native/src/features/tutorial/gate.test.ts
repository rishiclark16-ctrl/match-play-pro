import { describe, expect, test } from 'bun:test';
import { createSeenStore } from '../onboarding/seenStore';
import { shouldShowTour } from './gate';
import { APP_STEPS, scorecardSteps } from './copy';

const store = () => {
  const data = new Map<string, string>();
  const rpc: string[] = [];
  const seen = createSeenStore({ getItem: async k => data.get(k) ?? null, setItem: async (k, v) => { data.set(k, v); } },
    async k => { rpc.push(k); });
  return { seen, rpc };
};

describe('tours show once ever', () => {
  test('new golfer sees it; closing it is remembered on the phone and the profile', async () => {
    const { seen, rpc } = store();
    const profile = async () => ({ id: 'u', tutorials_seen: [] });
    expect(await shouldShowTour('app', seen, profile)).toBe(true);
    await seen.markTutorialSeen('app');
    expect(await shouldShowTour('app', seen, profile)).toBe(false);
    expect(rpc.join()).toBe('app');
  });
  test('the profile remembers across a reinstall, per tour', async () => {
    const { seen } = store();
    const profile = async () => ({ id: 'u', tutorials_seen: ['scorecard'] });
    expect(await shouldShowTour('scorecard', seen, profile)).toBe(false);
    expect(await shouldShowTour('app', seen, profile)).toBe(true);
  });
  test('stays quiet when the profile cannot be read', async () => {
    expect(await shouldShowTour('app', store().seen, async () => null)).toBe(false);
  });
});

describe('copy', () => {
  test('names the players, never the old + button', () => {
    expect(scorecardSteps(['Sam Carter', 'Jack T'])[0].examples![0]).toBe('"Sam 5, Jack 4"');
    expect(scorecardSteps([])[0].examples![1]).toBe('"birdie for Mike"');
    expect(APP_STEPS.map(s => s.body).join(' ')).not.toContain('"+" button');
  });
});
