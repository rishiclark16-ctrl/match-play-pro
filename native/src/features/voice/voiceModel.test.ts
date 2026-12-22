import { describe, expect, test } from 'bun:test';
import { proposeScores, scoreWrites, confidenceCopy, toParLabel } from './voiceModel';

const players = [{ id: 'p1', name: 'Sam Reed' }, { id: 'p2', name: 'Jack Turner' }, { id: 'p3', name: 'Michael Brooks' }];

describe('voice scoring', () => {
  test('names with numbers map to setScore writes on the hole', () => {
    const p = proposeScores('Sam 4 Jack 5 Michael 3', players, 7, 4);
    expect(scoreWrites(p)).toEqual([['p1', 7, 4], ['p2', 7, 5], ['p3', 7, 3]]);
    expect(p.missing).toEqual([]);
    expect(p.lines.find(l => l.playerId === 'p3')?.toPar).toBe(-1);
  });
  test('golf terms are relative to the hole par', () => {
    const p = proposeScores('Sam birdie Jack bogey', players, 3, 5);
    expect(scoreWrites(p)).toEqual([['p1', 3, 4], ['p2', 3, 6]]);
    expect(p.missing).toEqual(['Michael Brooks']);
  });
  test('all pars scores everyone', () => {
    const p = proposeScores('all pars', players, 1, 4);
    expect(scoreWrites(p).map(w => w[2])).toEqual([4, 4, 4]);
  });
  test('nickname matches', () => {
    const p = proposeScores('Mike 5', players, 2, 4);
    expect(scoreWrites(p)).toEqual([['p3', 2, 5]]);
  });
  test('nothing recognised is low confidence with no writes', () => {
    const p = proposeScores('what a shot', players, 2, 4);
    expect(scoreWrites(p)).toEqual([]);
    expect(p.confidence).toBe('low');
    expect(confidenceCopy(p.confidence).tone).toBe('warn');
  });
  test('labels', () => {
    expect(toParLabel(0)).toBe('Par'); expect(toParLabel(-1)).toBe('Birdie'); expect(toParLabel(4)).toBe('+4');
  });
});

import { appendTranscript } from './voiceModel';
test('play: transcript appends to typed text', () => {
  expect(appendTranscript('', 'Sonoma with Jack')).toBe('Sonoma with Jack');
  expect(appendTranscript('Sonoma with Jack', '$5 Nassau')).toBe('Sonoma with Jack, $5 Nassau');
  expect(appendTranscript('Sonoma.', 'skins')).toBe('Sonoma. skins');
});
