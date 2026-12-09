import { useState } from 'react';
import { toast } from 'sonner';
import { hapticLight, hapticSuccess, hapticError } from '@/lib/haptics';
import { sendPushToProfiles } from '@/lib/pushUtils';
import { Player, Round } from '@/types/golf';
import { NetSettlement } from '@/lib/games/settlement';
import { buildLedgerEntries } from '@/lib/buildLedgerEntries';

interface LedgerEntry {
  profileId: string;
  amount: number;
  gameBreakdown: { round: number };
}

interface UseAddToTabArgs {
  round: Round | null;
  id: string | undefined;
  settlements: NetSettlement[];
  rawPlayers: Player[];
  syncRoundToLedger: (
    roundId: string,
    groupId: string,
    entries: LedgerEntry[]
  ) => Promise<unknown>;
}

interface UseAddToTabResult {
  addingToTab: boolean;
  addedToGroupId: string | null;
  showGroupPicker: boolean;
  setShowGroupPicker: (open: boolean) => void;
  handleAddToTab: (groupId: string) => Promise<void>;
}

/**
 * Encapsulates the "Add round to group tab" UX:
 * - Aggregates per-player net amounts from settlements.
 * - Calls `syncRoundToLedger` and surfaces toast + haptic feedback.
 * - Sends a push to profiles that owe money so they see the tab update.
 *
 * Behavior is identical to the previous inline handler — this hook only
 * relocates the state + handler so the page stays slim.
 */
export function useAddToTab({
  round,
  id,
  settlements,
  rawPlayers,
  syncRoundToLedger,
}: UseAddToTabArgs): UseAddToTabResult {
  const [addingToTab, setAddingToTab] = useState(false);
  const [addedToGroupId, setAddedToGroupId] = useState<string | null>(null);
  const [showGroupPicker, setShowGroupPicker] = useState(false);

  const handleAddToTab = async (groupId: string) => {
    if (!round || !id) return;
    setAddingToTab(true);
    hapticLight();
    try {
      // Guests' balances go to the round's host so the tab always sums to zero (Notion 09.2 M8).
      const built = buildLedgerEntries(settlements, rawPlayers, round.createdBy);
      if (!built.ok) {
        hapticError();
        toast.error(built.error);
        return;
      }
      const { entries, guestNames, ghostPot } = built;

      await syncRoundToLedger(id, groupId, entries);
      hapticSuccess();
      setAddedToGroupId(groupId);
      setShowGroupPicker(false);
      // Ghost money is a pot, settled outside the tab (as the results screen shows it).
      const notes = [
        guestNames.length > 0 ? `${guestNames.join(', ')}'s balance is on the host` : null,
        ghostPot > 0 ? `the $${ghostPot.toFixed(2)} ghost pot isn't on the tab` : null,
      ].filter(Boolean);
      toast.success(notes.length > 0 ? `Round added to group tab — ${notes.join('; ')}` : 'Round added to group tab!');
      // Notify players with negative net amounts (they owe money)
      const owingProfileIds = entries
        .filter(e => e.amount < 0)
        .map(e => e.profileId);
      if (owingProfileIds.length > 0) {
        sendPushToProfiles({
          profileIds: owingProfileIds,
          title: 'Tab updated ⛳',
          body: `${round?.courseName ?? 'A round'} was added to your group tab`,
          data: { route: '/groups' },
          type: 'tabAddedTo',
        });
      }
    } catch {
      hapticError();
      toast.error('Failed to add to tab — try again');
    } finally {
      setAddingToTab(false);
    }
  };

  return {
    addingToTab,
    addedToGroupId,
    showGroupPicker,
    setShowGroupPicker,
    handleAddToTab,
  };
}
