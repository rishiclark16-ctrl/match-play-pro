import { APP_STORE_URL } from '@/lib/inviteFriends';
import type { Player } from '@/types/golf';

/** Players the host added by name: no app account yet, not a ghost. */
export function guestSeats(players: Pick<Player, 'id' | 'name' | 'profileId' | 'isGhost'>[]) {
  return players.filter((p) => !p.profileId && !p.isGhost);
}

/**
 * Text message for one guest. Works whether or not they have the app:
 * install from the App Store link, tap Join, enter the code, pick their name.
 * (No https deep link: universal links aren't set up on one domain yet.)
 */
export function buildSeatInviteText(opts: { guestName: string; hostName?: string | null; courseName: string; joinCode: string }): string {
  const first = opts.guestName.trim().split(/\s+/)[0] || 'mate';
  const host = opts.hostName?.trim().split(/\s+/)[0];
  const code = opts.joinCode.trim().toUpperCase();
  return [
    host ? `${first}, ${host} has put you on the card at ${opts.courseName}. ⛳` : `${first}, you're on the card at ${opts.courseName}. ⛳`,
    'Follow your score and the bets live on MATCH, and see who owes who at the end.',
    '',
    `1. Get the app: ${APP_STORE_URL}`,
    `2. Tap Join and enter code ${code}`,
    `3. Pick "${opts.guestName.trim()}"`,
  ].join('\n');
}

const KEY = 'match-invite-prompted';

/** Whether the invite sheet has already been shown for this round on this phone. */
export function invitePrompted(roundId: string): boolean {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]') as string[];
    return list.includes(roundId);
  } catch {
    return false;
  }
}

export function markInvitePrompted(roundId: string): void {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]') as string[];
    if (!list.includes(roundId)) localStorage.setItem(KEY, JSON.stringify([...list, roundId].slice(-50)));
  } catch {
    /* storage unavailable: the sheet may show again, which is harmless */
  }
}
