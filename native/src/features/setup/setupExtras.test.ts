import { describe, expect, it } from 'bun:test';
import { applyExtras, bestBallTeams, DEFAULT_EXTRAS, extrasProblem, playingHandicapFor } from './setupExtras';
import { initialSetup, toCreateInput, type SetupState } from './setupModel';

const tee = { tee_name: 'Blue', slope_rating: 130, course_rating: 72, holes: Array.from({ length: 18 }, (_, i) => ({ par: i < 9 ? 4 : 5, handicap: i + 1 })) };
const white = { tee_name: 'White', slope_rating: 120, course_rating: 70 };
function four(): SetupState {
  const s = initialSetup({ key: 'a', name: 'Ann', handicap: 10 });
  return { ...s, course: { id: 'c', club_name: 'Club' } as never, tee, players: ['a', 'b', 'c', 'd'].map(k => ({ key: k, name: k, handicap: 10 })) };
}
let n = 0; const id = () => `g${n++}`;

describe('setupExtras', () => {
  it('splits best-ball teams from picks, filling unpicked', () => {
    const [a, b] = bestBallTeams([{ key: 'a' }, { key: 'b' }, { key: 'c' }, { key: 'd' }], { a: 'A', c: 'A' });
    expect(a.playerIds).toEqual(['a', 'c']);
    expect(b.playerIds).toEqual(['b', 'd']);
  });
  it('flags an empty best-ball team', () => {
    const s = four(); s.games.bestball.on = true;
    expect(extrasProblem(s, { ...DEFAULT_EXTRAS, bestBallTeam: { a: 'A', b: 'A', c: 'A', d: 'A' } })).toMatch(/team/);
  });
  it('applies teams, tees, manual strokes, back nine, gross and blind wolf', () => {
    const s = four(); s.games.bestball.on = true; s.games.wolf.on = true; s.holes = 9;
    const x = { ...DEFAULT_EXTRAS, bestBallTeam: { a: 'A', b: 'B', c: 'A', d: 'B' } as const, mixedTees: true, playerTee: { b: 'White' },
      handicapMode: 'manual' as const, manualStrokes: { c: 3 }, nine: 'back' as const, net: false, blindWolfMultiplier: 3 as const };
    const out = applyExtras(toCreateInput(s, 'c', id), s, x, [tee, white]);
    expect(out.games.every(g => g.useNet === false)).toBe(true);
    expect(out.games.find(g => g.type === 'bestball')?.teams?.[0].playerIds).toEqual(['a', 'c']);
    expect(out.games.find(g => g.type === 'wolf')?.blindWolfMultiplier).toBe(3);
    expect(out.holeInfo[0].par).toBe(5);
    expect(out.players.map(p => p.teeSetId)).toEqual(['blue', 'white', 'blue', 'blue']);
    expect(out.players[2].manualStrokes).toBe(3);
    expect(out.players[0].teamId).toBe('team-a');
    expect(out.teeSets?.length).toBe(2);
    expect(out.handicapMode).toBe('manual');
  });
  it('playing handicap uses slope', () => {
    expect(playingHandicapFor(10, { tee_name: "X", slope_rating: 140, course_rating: 72 }, 18)).toBeGreaterThan(10);
    expect(playingHandicapFor(null, null, 18)).toBeNull();
  });
});
