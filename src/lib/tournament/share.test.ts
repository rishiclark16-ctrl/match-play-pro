import { describe, it, expect } from 'vitest';
import { formatToPar, tournamentInviteText } from './share';

describe('tournament share', () => {
  it('formats to par like a leaderboard', () => {
    expect([formatToPar(0), formatToPar(3), formatToPar(-2)]).toEqual(['E', '+3', '-2']);
  });
  it('invite carries the name and code', () => {
    const t = tournamentInviteText('Myrtle trip', 'FARE42');
    expect(t).toContain('Myrtle trip');
    expect(t).toContain('FARE42');
  });
});
