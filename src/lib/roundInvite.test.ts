import { describe, it, expect, beforeEach } from 'vitest';
import { guestSeats, buildSeatInviteText, invitePrompted, markInvitePrompted } from './roundInvite';
import { APP_STORE_URL } from './inviteFriends';

describe('guestSeats', () => {
  it('keeps only named guests without an account', () => {
    const seats = guestSeats([
      { id: '1', name: 'Me', profileId: 'u1' },
      { id: '2', name: 'Jack' },
      { id: '3', name: 'Ghost', isGhost: true },
      { id: '4', name: 'Tim', profileId: undefined },
    ]);
    expect(seats.map((s) => s.id)).toEqual(['2', '4']);
  });
});

describe('buildSeatInviteText', () => {
  it('names the guest, host, course, code and the seat to pick', () => {
    const text = buildSeatInviteText({ guestName: 'Jack Thompson', hostName: 'Sam Carter', courseName: 'Sonoma GC', joinCode: 'ab12cd' });
    expect(text).toContain('Jack, Sam has put you on the card at Sonoma GC');
    expect(text).toContain(APP_STORE_URL);
    expect(text).toContain('code AB12CD');
    expect(text).toContain('Pick "Jack Thompson"');
  });

  it('works without a host name', () => {
    expect(buildSeatInviteText({ guestName: 'Tim', courseName: 'X', joinCode: 'QQQQQQ' })).toContain("Tim, you're on the card at X");
  });
});

describe('invitePrompted', () => {
  beforeEach(() => localStorage.clear());
  it('remembers rounds it was shown for', () => {
    expect(invitePrompted('r1')).toBe(false);
    markInvitePrompted('r1');
    expect(invitePrompted('r1')).toBe(true);
    expect(invitePrompted('r2')).toBe(false);
  });
});
