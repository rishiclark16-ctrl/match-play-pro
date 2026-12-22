/** "Invite your group" (web InviteFriendsRow): the App Store link + my friend code through the share sheet. */
import { buildInviteText, type InviteOutcome } from '@/lib/inviteFriends';

/** React Native's Share.share, injected so this can be tested. */
export type ShareSheet = (content: { message: string }) => Promise<{ action: string }>;

/** Never throws. iOS reports a dismissed sheet as `dismissedAction`. */
export async function shareAppInvite(
  name: string | null | undefined, friendCode: string | null | undefined, share: ShareSheet,
): Promise<Exclude<InviteOutcome, 'copied'>> {
  try {
    const res = await share({ message: buildInviteText(name, friendCode) });
    return res.action === 'dismissedAction' ? 'cancelled' : 'shared';
  } catch {
    return 'failed';
  }
}
