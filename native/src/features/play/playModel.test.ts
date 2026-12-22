import { describe, it, expect } from 'bun:test';
import { buildDraft, canTeeOff, type DraftDeps } from '@/lib/roundPlan/buildDraft';
import { localParse } from '@/lib/roundPlan/localParse';
import { draftToCreateInput, fixAction, teamPairings, gameLine, draftedProps } from './playModel';
import { buildRoundRows } from '../../data/createRoundRows';

const holes = Array.from({ length: 18 }, (_, i) => ({ par: 4, yardage: 380, handicap: i + 1 }));
let n = 0;
const deps: DraftDeps = {
  searchCourses: async () => [{ id: 'c1', club_name: 'Sonoma Gc', course_name: 'Sonoma Gc' }],
  getCourseDetails: async () => ({ id: 'c1', club_name: 'Sonoma Gc', course_name: 'Sonoma Gc', tees: { male: [{ tee_name: 'II', total_yards: 6652, slope_rating: 136, course_rating: 72.7, number_of_holes: 18, par_total: 72, holes }] } }),
  friends: [{ profileId: 'f-jack', name: 'Jack Turner', handicap: 8 }, { profileId: 'f-mike', name: 'Michael Brooks', handicap: 14 }],
  user: { profileId: 'u1', name: 'Sam Lee', handicap: 10, teePreference: null },
  isPro: true, maxPlayers: 8, generateId: () => `id${n++}`,
};

describe('play model', () => {
  it('a typed round becomes a draft, then createRound rows with real ids', async () => {
    const text = 'sonoma with jack and mike, $5 skins';
    const d = await buildDraft(localParse(text), text, 'local', deps);
    expect(d.course?.name).toBeTruthy();
    expect(canTeeOff(d)).toBe(true);
    const input = draftToCreateInput(d, 'course-local');
    expect(input.players.map(p => p.profileId)).toEqual(['u1', 'f-jack', 'f-mike']);
    expect(input.courseName).toContain('(II)');
    const rows = buildRoundRows(input, { userId: 'u1', roundId: 'R', joinCode: 'ABCDEF', playerIds: ['a', 'b', 'c'] });
    expect(rows.round.games.map(g => g.type)).toContain('skins');
    expect(d.games.map(gameLine).join()).toContain('$5');
  });
  it('maps fixes to screen actions', () => {
    expect(fixAction({ label: 'Leave out', apply: { dropKeys: ['vegas'] } }).kind).toBe('apply');
    expect(fixAction({ label: 'Search', open: 'course' }).kind).toBe('course');
    expect(fixAction({ label: 'Build it', open: 'builder', target: 'loser buys beer' })).toEqual({ kind: 'builder', text: 'loser buys beer' });
    expect(fixAction({ label: 'Change', open: 'stake', target: 'skins' })).toEqual({ kind: 'stake', key: 'skins' });
    expect(fixAction({ label: 'Teams', open: 'teams' }).kind).toBe('unsupported');
    expect(fixAction({ label: 'Teams', open: 'teams', target: 'g1' })).toEqual({ kind: 'teams', key: 'g1' });
  });
});

describe('teamPairings', () => {
  it('offers three pairings for a foursome', () => {
    const ps = ['Sam Hill', 'Jack', 'Mike', 'Tim'].map((n, i) => ({ key: `p${i}`, name: n }));
    const out = teamPairings(ps);
    expect(out.map(o => o.label)).toEqual(['Sam & Jack', 'Sam & Mike', 'Sam & Tim']);
    expect(out[1].teams).toEqual([['p0', 'p2'], ['p1', 'p3']]);
    expect(teamPairings(ps.slice(0, 3))).toEqual([]);
  });
});

describe('draftedProps', () => {
  it('sends codes and counts, never names or the sentence', () => {
    const d = {
      issues: [{ field: 'course', message: 'Sonoma with Jack', code: 'course_missing' }, { field: 'games', message: 'x' }],
      notes: [{ said: 'closest to the pin', why: 'side_bet', message: '', fixes: [] }],
      assumptions: ['a'], players: [{ name: 'Jack' }], games: [{ type: 'skins' }], notARound: false,
    } as never;
    const props = draftedProps(d, 'ai', 1200);
    expect(props).toMatchObject({ source: 'ai', ms: 1200, issues: 2, issue_codes: ['course_missing', 'other'], not_set_up: ['side_bet'], players: 1, games: ['skins'], ready: false });
    expect(JSON.stringify(props)).not.toContain('Jack');
  });
});
