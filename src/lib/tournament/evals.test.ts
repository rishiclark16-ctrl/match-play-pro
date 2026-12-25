import { describe, it, expect } from 'vitest';
import { CASES } from '../../../evals/tournament/cases';
import { scoreCase } from '../../../evals/tournament/score';
import { parseTournament } from './parse';
import { readConfig } from './config';
import { toDraft } from '../../../supabase/functions/_shared/planTournamentPrompt';

// Ratchet: the offline parser must keep passing at least this many eval cases. Raise it as
// the parser improves; never lower it.
const LOCAL_BASELINE = 37;

describe('tournament evals (offline half)', () => {
  it(`offline parser passes at least ${LOCAL_BASELINE}/${CASES.length} cases`, () => {
    const failed = CASES.filter(c => scoreCase(c, parseTournament(c.text)).length).map(c => c.id);
    expect(CASES.length - failed.length, `failing: ${failed.join(', ')}`).toBeGreaterThanOrEqual(LOCAL_BASELINE);
  });
  it('case ids are unique', () => {
    expect(new Set(CASES.map(c => c.id)).size).toBe(CASES.length);
  });
  it("the AI's draft conversion survives the app's clamping unchanged", () => {
    const d = toDraft({ name: ' Saturday Cup ', format: 'net', entryFee: 20, fieldSize: 16, handicapPct: 90, handicapCap: 20, teamMode: 'pairs', teamScoring: 'best_ball', teamCounts: 1, alsoIndividual: false, flights: 2, tiebreak: 'countback', skins: true, skinsFee: 5, skinsNet: true, ctp: [{ holes: [], prize: 10 }], longDrive: [{ holes: [9], prize: 0 }], ryder: false, teamA: '', teamB: '', series: '', notes: ['Calcutta'] });
    expect(readConfig(d.config)).toEqual(d.config);
    expect(d).toMatchObject({ name: 'Saturday Cup', entryFee: 20, fieldSize: 16 });
    expect(d.config.contests.map(c => c.holes)).toEqual(['par3s', [9]]);
  });
  it('clamps silly model output', () => {
    const d = toDraft({ name: '', format: 'net', entryFee: 1e9, fieldSize: -3, handicapPct: 400, handicapCap: 0, teamMode: 'none', teamScoring: 'best_ball', teamCounts: 0, alsoIndividual: false, flights: 0, tiebreak: 'share', skins: false, skinsFee: 0, skinsNet: true, ctp: [], longDrive: [], ryder: false, teamA: '', teamB: '', series: '', notes: Array(20).fill('x'.repeat(500)) });
    expect(d.entryFee).toBe(10000);
    expect(d.fieldSize).toBeNull();
    expect(d.config.handicapPct).toBe(1);
    expect(d.notes.length).toBe(8);
    expect(d.notes[0].length).toBe(120);
    expect(readConfig(d.config).flights).toBe(1);
  });
});
