import { describe, expect, it } from 'bun:test';
import { buildFollowed, followedMeta, friendIdsOf } from './followed';

const rounds = [{ id: 'r1', course_name: 'Sonoma Gc', created_by: 'f1' }, { id: 'r2', course_name: 'Mine', created_by: 'me' }];
const players = [
  { round_id: 'r1', name: 'Jack T', profile_id: 'f1', profiles: { full_name: 'Jack Thompson', avatar_url: 'a.jpg' } },
  { round_id: 'r1', name: 'Mike Brooks', profile_id: null },
  { round_id: 'r1', name: 'Al', profile_id: null },
  { round_id: 'r1', name: 'Bo', profile_id: null },
];
const scores = [{ round_id: 'r1', hole_number: 7 }, { round_id: 'r1', hole_number: 3 }, { round_id: 'r2', hole_number: 18 }];

describe('followed rounds', () => {
  it('takes the other side of each friendship once', () => {
    expect(friendIdsOf([{ user_id: 'me', friend_id: 'a' }, { user_id: 'a', friend_id: 'me' }, { user_id: 'b', friend_id: 'me' }], 'me')).toEqual(['a', 'b']);
  });
  it('leaves out rounds I am in and names the creator', () => {
    const [r, ...rest] = buildFollowed(rounds, players, scores, new Set(['r2']));
    expect(rest).toEqual([]);
    expect(r).toMatchObject({ creatorName: 'Jack Thompson', creatorAvatar: 'a.jpg', thru: 7 });
    expect(followedMeta(r)).toBe('Jack, Mike, Al +1 · thru 7');
  });
  it('copes with a round nobody has scored', () => {
    const [r] = buildFollowed([rounds[0]], [], []);
    expect(r).toMatchObject({ creatorName: 'Unknown', thru: 0 });
  });
});
