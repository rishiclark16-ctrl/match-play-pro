import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { checkAutoPress } from '@/lib/games/nassau';
import { computeRoundMoney, lastHoleOf } from '@/lib/games/roundMoney';
import { usesCurrentRules } from '@/lib/games/rules';
import { sendPushToProfiles } from '@/lib/pushUtils';
import type { Press, PlayerWithScores, Round, Score } from '@/types/golf';

interface UseNassauAutoPressArgs {
  round: Round | null | undefined;
  roundScores: Score[];
  playersWithScores: PlayerWithScores[];
  onAddPress: (press: Press) => void;
  /** Only one phone should run the check (the round creator's), or every phone in the
   *  group adds the press, toasts and pushes. */
  enabled?: boolean;
}

/**
 * Watches the scoresheet for a Nassau auto-press condition (player goes 2-down)
 * and, when triggered, dispatches the press, toasts the scorekeeper, and pushes
 * a notification to all players with accounts. Heads-up only — does not affect
 * scoring math itself.
 *
 * Extracted from Scorecard.tsx so the page stays focused on render orchestration.
 */
export function useNassauAutoPress({
  round,
  roundScores,
  playersWithScores,
  onAddPress,
  enabled = true,
}: UseNassauAutoPressArgs): void {
  // Under the 3.10 rules presses are worked out from the card, so there is nothing to
  // save: this only tells the group when a score starts a new one.
  const known = useRef<{ roundId: string; keys: Set<string> } | null>(null);
  useEffect(() => {
    if (!round || !enabled || !playersWithScores.length) return;
    const game = round.games?.find(g => usesCurrentRules(g) && (g.type === 'house' || (g.type === 'nassau' && g.autoPress)));
    if (!game) return;
    const { results } = computeRoundMoney({ round, players: playersWithScores, scores: roundScores, throughHole: lastHoleOf(round), live: true });
    const pairs = (game.type === 'house' ? results.houseGameResult?.nassauPairs : results.nassauPairs) ?? [];
    const presses = pairs.flatMap(p => p.bets.filter(b => b.pressedBy).map(b => ({ ...b, key: `${p.players.join()}:${b.from}` })));
    const before = known.current?.roundId === round.id ? known.current.keys : null;
    known.current = { roundId: round.id, keys: new Set(presses.map(p => p.key)) };
    if (!before) return; // opening the round is not news
    for (const press of presses.filter(p => !before.has(p.key))) {
      const name = (playersWithScores.find(p => p.id === press.pressedBy)?.name || 'Player').split(' ')[0];
      toast.info(`${name} presses from hole ${press.from}`, { description: `$${game.stakes}, to hole ${press.to}`, duration: 4000 });
      const profileIds = playersWithScores.flatMap(p => (p.profileId ? [p.profileId] : []));
      if (profileIds.length) {
        sendPushToProfiles({
          profileIds,
          title: 'New press ⛳',
          body: `${name} presses: $${game.stakes} from hole ${press.from}`,
          data: { roundId: round.id, route: `/round/${round.id}` },
          type: 'pressTriggered',
        });
      }
    }
  }, [round, roundScores, playersWithScores, enabled]);

  useEffect(() => {
    if (!round || !enabled) return;

    const nassauGame = round.games?.find(g => g.type === 'nassau');
    if (!nassauGame || !nassauGame.autoPress || usesCurrentRules(nassauGame)) return;
    if (playersWithScores.length !== 2) return;

    // Build strokes map if using net scoring
    let strokesPerHole: Map<string, Map<number, number>> | undefined;
    if (nassauGame.useNet) {
      strokesPerHole = new Map();
      for (const player of playersWithScores) {
        if (player.strokesPerHole) {
          strokesPerHole.set(player.id, player.strokesPerHole);
        }
      }
      if (strokesPerHole.size === 0) strokesPerHole = undefined;
    }

    const autoPress = checkAutoPress(
      roundScores,
      playersWithScores,
      nassauGame.stakes,
      round.presses || [],
      round.holes,
      strokesPerHole
    );

    if (!autoPress) return;

    const pressingPlayer = playersWithScores.find(p => p.id === autoPress.initiatedBy);
    onAddPress(autoPress);
    toast.info(
      `Auto-Press! ${(pressingPlayer?.name || 'Player').split(' ')[0]} is 2 down`,
      {
        description: `Press $${nassauGame.stakes} starting hole ${autoPress.startHole}`,
        duration: 4000,
      }
    );

    // Notify all players with accounts
    const profileIds = playersWithScores
      .filter(p => p.profileId)
      .map(p => p.profileId as string);
    if (profileIds.length > 0) {
      sendPushToProfiles({
        profileIds,
        title: 'Auto-press! ⛳',
        body: `${(pressingPlayer?.name || 'Player').split(' ')[0]} is 2 down and got desperate — $${nassauGame.stakes} press from hole ${autoPress.startHole}`,
        data: { roundId: round.id, route: `/round/${round.id}` },
        type: 'pressTriggered',
      });
    }
  }, [round, roundScores, playersWithScores, onAddPress, enabled]);
}
