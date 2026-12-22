import { describe, expect, it } from 'bun:test';
import { bannerState, countQueued } from './offlineBannerModel';
describe('offline banner', () => {
  it('says what web says', () => {
    expect(bannerState(false, false, 3)).toEqual({ kind: 'offline', text: 'No connection · 3 scores queued' });
    expect(bannerState(false, false, 1).kind === 'offline' && bannerState(false, false, 1)).toMatchObject({ text: 'No connection · 1 score queued' });
    expect(bannerState(true, false, 2)).toEqual({ kind: 'syncing', text: 'Back online · Syncing…' });
    expect(bannerState(true, false, 0)).toEqual({ kind: 'hidden' });
  });
  it('counts queued scores across rounds', () => {
    expect(countQueued([['match:score-queue:a', '[1,2]'], ['match:score-queue:b', '[3]'], ['other', '[1]'], ['match:score-queue:c', 'bad']])).toBe(3);
  });
});
