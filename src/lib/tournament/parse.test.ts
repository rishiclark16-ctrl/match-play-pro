import { describe, it, expect } from 'vitest';
import { parseTournament } from './parse';

describe('parseTournament (offline)', () => {
  it('reads a full member-guest sentence', () => {
    const d = parseTournament('Saturday Cup at Sonoma, 16 guys, net best ball, $20 in, two flights, skins $5 and closest to the pin on the par 3s for $10');
    expect(d.name).toBe('Saturday Cup');
    expect(d).toMatchObject({ format: 'net', entryFee: 20, fieldSize: 16 });
    expect(d.config.flights).toBe(2);
    expect(d.config.teams).toMatchObject({ mode: 'pairs', scoring: 'best_ball' });
    expect(d.config.skins).toEqual({ fee: 5, net: true });
    expect(d.config.contests[0]).toMatchObject({ type: 'ctp', holes: 'par3s', prize: 10 });
  });
  it('scramble, stableford, ryder, allowance, series', () => {
    expect(parseTournament('two man scramble, $50 a head').config.teams).toMatchObject({ mode: 'pairs', scoring: 'scramble' });
    expect(parseTournament('Stableford, 90% handicaps capped at 20').config).toMatchObject({ handicapPct: 0.9, handicapCap: 20 });
    expect(parseTournament('Myrtle trip Ryder Cup, 8 guys').config.ryder.on).toBe(true);
    expect(parseTournament('gross, counts toward the Tuesday league').config.series).toBe('Tuesday League');
    expect(parseTournament('gross only').format).toBe('gross');
  });
  it('notes what it cannot set up', () => {
    expect(parseTournament('scramble with a calcutta and mulligans').notes).toHaveLength(2);
  });
});
