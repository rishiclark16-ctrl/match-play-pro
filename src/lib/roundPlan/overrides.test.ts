import { describe, expect, it } from 'vitest';
import { mergeOverrides } from './overrides';

describe('mergeOverrides', () => {
  it('keeps every earlier choice when a new one is made', () => {
    let o = mergeOverrides({}, { acknowledged: ['unsaid:skins'], stakeFor: { skins: 2 } });
    o = mergeOverrides(o, { acknowledged: ['unclear:the usual'], stakeFor: { nassau: 5 }, dropKeys: ['vegas'] });
    o = mergeOverrides(o, { swapGames: { vegas: 'nines' }, teamsFor: { match: [['a', 'b'], ['c', 'd']] }, dropKeys: ['vegas'] });
    expect(o.acknowledged).toEqual(['unsaid:skins', 'unclear:the usual']);
    expect(o.stakeFor).toEqual({ skins: 2, nassau: 5 });
    expect(o.dropKeys).toEqual(['vegas']);
    expect(o.swapGames).toEqual({ vegas: 'nines' });
    expect(o.teamsFor?.match).toEqual([['a', 'b'], ['c', 'd']]);
  });

  it('a new amount for the same game replaces the old one', () => {
    const o = mergeOverrides({ stakeFor: { skins: 2 } }, { stakeFor: { skins: 0 } });
    expect(o.stakeFor).toEqual({ skins: 0 });
  });

  it('picking a new course forgets the tee picked for the old one', () => {
    const o = mergeOverrides({ teeName: 'Blue' }, { course: { id: 1 } as never });
    expect(o.teeName).toBeUndefined();
  });
});
