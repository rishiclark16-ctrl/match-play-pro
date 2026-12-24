import { describe, it, expect } from 'vitest';
import { explainUnsupported } from './notes';

describe('explainUnsupported: several groups', () => {
  it('points a tournament at Tournaments with a one-tap fix', () => {
    const { notes } = explainUnsupported([{ said: 'a tournament for the club', why: 'limit' }]);
    expect(notes[0].message).toMatch(/start a tournament/i);
    expect(notes[0].message).not.toMatch(/one round per group/i);
    expect(notes[0].fixes).toEqual([{ label: 'Start a tournament', open: 'tournament' }]);
  });

  it('does the same for two foursomes', () => {
    const { notes } = explainUnsupported([{ said: 'two foursomes', why: 'limit' }]);
    expect(notes[0].fixes[0]?.open).toBe('tournament');
  });

  it('leaves other limits without the tournament fix', () => {
    const { notes } = explainUnsupported([{ said: 'shotgun start', why: 'limit' }]);
    expect(notes[0].fixes).toEqual([]);
  });
});
