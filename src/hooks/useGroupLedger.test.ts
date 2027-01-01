import { describe, expect, it } from 'vitest';
import { netBalanceOf } from './useGroupLedger';

describe('netBalanceOf', () => {
  it('settling a $20 debt takes both players to zero', () => {
    const payer = { totalWon: 0, totalLost: -20, totalSettledOut: 20, totalSettledIn: 0 };
    const receiver = { totalWon: 20, totalLost: 0, totalSettledOut: 0, totalSettledIn: 20 };
    expect(netBalanceOf(payer)).toBe(0);
    expect(netBalanceOf(receiver)).toBe(0);
  });
  it('a part payment leaves the rest owed', () => {
    expect(netBalanceOf({ totalWon: 0, totalLost: -30, totalSettledOut: 10, totalSettledIn: 0 })).toBe(-20);
    expect(netBalanceOf({ totalWon: 30, totalLost: 0, totalSettledOut: 0, totalSettledIn: 10 })).toBe(20);
  });
  it('balances still sum to zero after settling', () => {
    const players = [
      { totalWon: 30, totalLost: 0, totalSettledOut: 0, totalSettledIn: 25 },
      { totalWon: 0, totalLost: -20, totalSettledOut: 15, totalSettledIn: 0 },
      { totalWon: 0, totalLost: -10, totalSettledOut: 10, totalSettledIn: 0 },
    ];
    expect(players.reduce((t, p) => t + netBalanceOf(p), 0)).toBe(0);
  });
});
