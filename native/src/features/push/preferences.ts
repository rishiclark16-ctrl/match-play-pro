/**
 * Notification preferences: stored in profiles.notification_preferences
 * (jsonb) exactly like the web app; send-push reads them server-side.
 * Keys/defaults copied from src/hooks/useProfile.ts (importing it would pull the web
 * tree into the native typecheck).
 */
/** Same keys as NotificationPreferences in src/hooks/useProfile.ts. */
export type NotificationPreferences = Record<
  | 'roundInvites' | 'friendStartedRound' | 'watch_party' | 'roundCompleted' | 'scoreEnteredForYou'
  | 'pressTriggered' | 'pressedBack' | 'tabSettled' | 'tabAddedTo' | 'youWonBig' | 'youLostBig'
  | 'holeInOne' | 'eagleLogged' | 'friendRequestReceived' | 'friendRequestAccepted' | 'groupInvite'
  | 'friendRequests' | 'weeklyRecap',
  boolean
>;

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  roundInvites: true, friendStartedRound: true, watch_party: true, roundCompleted: true,
  scoreEnteredForYou: true, pressTriggered: true, pressedBack: true, tabSettled: true,
  tabAddedTo: true, youWonBig: true, youLostBig: true, holeInOne: true, eagleLogged: true,
  friendRequestReceived: true, friendRequestAccepted: true, groupInvite: true,
  friendRequests: true, weeklyRecap: true,
};

export const NOTIFICATION_OPTIONS: { key: keyof NotificationPreferences; label: string; desc: string }[] = [
  { key: 'roundInvites', label: 'Round Invites', desc: 'When someone adds you to a round' },
  { key: 'friendStartedRound', label: 'Friend Playing', desc: 'When a friend starts a round you can watch' },
  { key: 'watch_party', label: 'Watch Party', desc: 'When friends tee off — join the chat' },
  { key: 'roundCompleted', label: 'Match Results', desc: 'When a friend finishes a round' },
  { key: 'scoreEnteredForYou', label: 'Score Posted', desc: 'When someone logs a score on your behalf' },
  { key: 'pressTriggered', label: 'Auto-Press', desc: 'When an auto-press fires in your round' },
  { key: 'pressedBack', label: 'Pressed!', desc: 'When an opponent presses you manually' },
  { key: 'youWonBig', label: 'Payday', desc: "When you're owed money after a round" },
  { key: 'youLostBig', label: "Tab's Due", desc: 'When you owe money after a round' },
  { key: 'tabSettled', label: 'Tab Settled', desc: 'When group debts are settled' },
  { key: 'tabAddedTo', label: 'Tab Added', desc: 'When a round is added to your group tab' },
  { key: 'holeInOne', label: 'Hole-in-One 🏆', desc: 'When anyone in your round aces a hole' },
  { key: 'eagleLogged', label: 'Eagle Spotted', desc: 'When anyone in your round logs an eagle' },
  { key: 'friendRequestReceived', label: 'New Friend Requests', desc: 'When someone sends you a request' },
  { key: 'friendRequestAccepted', label: 'Friend Accepted', desc: 'When someone accepts your request' },
  { key: 'groupInvite', label: 'Group Invites', desc: "When you're added to a golf group" },
  { key: 'weeklyRecap', label: 'Weekly Recap', desc: 'Monday morning summary of your week on the course' },
];

/** Stored value (possibly null/partial/old) → full prefs; missing keys default on. */
export function mergePreferences(stored: unknown): NotificationPreferences {
  const out = { ...DEFAULT_NOTIFICATION_PREFERENCES };
  if (stored && typeof stored === 'object') {
    for (const k of Object.keys(out) as (keyof NotificationPreferences)[]) {
      const v = (stored as Record<string, unknown>)[k];
      if (typeof v === 'boolean') out[k] = v;
    }
  }
  return out;
}
