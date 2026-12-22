import { describe, it, expect } from 'bun:test';
import { buildRoundRows, makeJoinCode } from './createRoundRows';
import type { GameConfig, HoleInfo } from '@/types/golf';

const holeInfo: HoleInfo[] = Array.from({ length: 9 }, (_, i) => ({ number: i + 1, par: 4, handicap: i + 1 })) as HoleInfo[];
const games = [{ id: 'g1', type: 'bestball', stakes: 5, teams: [{ id: 'A', name: 'A', playerIds: ['you', 'p2'] }, { id: 'B', name: 'B', playerIds: ['p3', 'p4'] }] }] as unknown as GameConfig[];

describe('buildRoundRows', () => {
  const input = {
    courseId: 'c', courseName: 'Sonoma', holes: 9 as const, holeInfo, strokePlay: true, matchPlay: false, games,
    players: [{ localId: 'you', name: 'Sam', profileId: 'u1' }, { localId: 'p2', name: 'Jack', profileId: 'f2' }, { localId: 'p3', name: 'Tim' }, { localId: 'p4', name: 'Ghost', isGhost: true, handicap: 0 }],
  };
  const r = buildRoundRows(input, { userId: 'u1', roundId: 'R', joinCode: 'ABCDEF', playerIds: ['i1', 'i2', 'i3', 'i4'] });
  it('remaps team ids to the real player ids', () => {
    const t = (r.games[0] as GameConfig).teams!;
    expect(t[0].playerIds).toEqual(['i1', 'i2']);
    expect(t[1].playerIds).toEqual(['i3', 'i4']);
    expect(r.round.teams).toEqual(t);
  });
  it('seat 0 is the creator; guests have no profile', () => {
    expect(r.players.map(p => p.profile_id)).toEqual(['u1', 'f2', null, null]);
    expect(r.players.map(p => p.order_index)).toEqual([0, 1, 2, 3]);
    expect(r.round.created_by).toBe('u1');
    expect(r.round.join_code).toBe('ABCDEF');
  });
  it('ghosts get net-par scores and invitees exclude creator/guests', () => {
    expect(r.ghostScores).toHaveLength(9);
    expect(r.ghostScores.every(s => s.player_id === 'i4' && s.strokes === 4)).toBe(true);
    expect(r.inviteeProfileIds).toEqual(['f2']);
  });
  it('join codes avoid I, O, 0, 1', () => {
    for (let i = 0; i < 50; i++) expect(makeJoinCode()).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  });
});
