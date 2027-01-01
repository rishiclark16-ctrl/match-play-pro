import { describe, it, expect } from 'vitest';
import { placeChanges, placesOf, prizeLadder, isFinal, gapToLead, ordinal, formatPrize } from './live';
import type { Standing } from './types';

const st = (key: string, place: number | null, rankValue = 0): Standing => ({
  entrantKey: key, name: key, position: place ? String(place) : '', place, holesPlayed: place ? 3 : 0,
  gross: 0, net: 0, toPar: rankValue, points: 0, rankValue, payout: 0,
});

describe('tournament live helpers', () => {
  it('reports how many places each player moved', () => {
    const prev = placesOf([st('a', 1), st('b', 2), st('c', 3)]);
    const d = placeChanges(prev, [st('c', 1), st('a', 2), st('b', 3), st('d', 4)]);
    expect(d.get('c')).toBe(2);
    expect(d.get('a')).toBe(-1);
    expect(d.get('b')).toBe(-1);
    expect(d.has('d')).toBe(false);
    expect(placeChanges(null, []).size).toBe(0);
  });

  it('splits the pot into a prize ladder that adds up', () => {
    expect(prizeLadder(100, [0.5, 0.3, 0.2])).toEqual([
      { place: 1, amount: 50 }, { place: 2, amount: 30 }, { place: 3, amount: 20 },
    ]);
    expect(prizeLadder(10, [0.6, 0.4]).reduce((a, p) => a + p.amount, 0)).toBe(10);
    expect(prizeLadder(0, [1])).toEqual([]);
  });

  it('is final when marked complete or every round is', () => {
    expect(isFinal('active', ['complete', 'complete'])).toBe(true);
    expect(isFinal('active', ['complete', 'active'])).toBe(false);
    expect(isFinal('complete', [])).toBe(true);
    expect(isFinal('active', [])).toBe(false);
  });

  it('says how far back a player is', () => {
    const board = [st('a', 1, -3), st('b', 2, -1), st('c', 2, -1)];
    expect(gapToLead(board[0], board, false)).toBe('Leading');
    expect(gapToLead(board[1], board, false)).toBe('2 shots back');
    expect(gapToLead(st('x', 2, -2), board, true)).toBe('1 point back');
    expect(gapToLead(st('z', null), board, false)).toBe('Not started');
  });

  it('formats places and prizes', () => {
    expect([1, 2, 3, 4, 11, 22].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '22nd']);
    expect(formatPrize(120)).toBe('$120');
    expect(formatPrize(7.5)).toBe('$7.50');
  });
});
