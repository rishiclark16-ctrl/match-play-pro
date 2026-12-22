/**
 * The links a round's scorecard carries: leaderboard, watch party (for spectators)
 * and the host's "Invite your group" (opens by itself once per round when the card has guests).
 */
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { guestSeats } from '@/lib/roundInvite';
import { useAuth } from '../../data';
import type { RoundData } from '../../data/contracts';
import { track } from '../../services/analytics';
import { Text } from '../../ui';
import { color, font, space, touch } from '../../theme/tokens';
import { JoinQrLink } from '../qr/JoinQrLink';
import { InviteSheet } from './InviteSheet';
import { invitePrompted, markInvitePrompted } from './inviteStore';

export function RoundActions({ data, holdInvite = false }: {
  data: RoundData;
  /** While the scorecard tour may still open, so two pop-ups never stack. */
  holdInvite?: boolean;
}) {
  const router = useRouter();
  const { userId } = useAuth();
  const { round, players } = data;
  const [open, setOpen] = useState(false);
  const isDemo = round.id.startsWith('demo');
  const isHost = !!userId && round.createdBy === userId;
  const spectator = !!userId && !isDemo && !players.some(p => p.profileId === userId) && !isHost;
  const guests = useMemo(() => guestSeats(players).map(p => ({ id: p.id, name: p.name })), [players]);
  const inviteReady = isHost && !isDemo && round.status !== 'complete' && guests.length > 0;

  useEffect(() => {
    if (!inviteReady || holdInvite) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (cancelled || (await invitePrompted(round.id)) || cancelled) return;
      await markInvitePrompted(round.id);
      setOpen(true);
      track('round_invite_shown', { round_id: round.id, guests: guests.length });
    }, 900);
    return () => { cancelled = true; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once when ready
  }, [inviteReady, holdInvite, round.id]);

  const link = (label: string, testID: string, onPress: () => void) => (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={{ minHeight: touch.min, justifyContent: 'center' }}>
      <Text variant="label" tone={color.forest} style={{ fontSize: 14, fontFamily: font.bold }}>{label}</Text>
    </Pressable>
  );
  const showBoard = players.length > 1 && !isDemo;
  const showQr = !isDemo && !spectator && round.status !== 'complete' && !!round.joinCode;
  if (!showBoard && !spectator && !inviteReady && !showQr) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.gutter, marginBottom: 6 }}>
      {showBoard && link('Leaderboard ›', 'scorecard-leaderboard', () => router.push({ pathname: '/round/[id]/leaderboard', params: { id: round.id } }))}
      {spectator && link('Watch party ›', 'scorecard-watch', () => router.push({ pathname: '/watch/[roundId]', params: { roundId: round.id } }))}
      {inviteReady && link('Invite group', 'scorecard-invite', () => setOpen(true))}
      {showQr && <JoinQrLink joinCode={round.joinCode} />}
      <InviteSheet visible={open} onClose={() => setOpen(false)} guests={guests} courseName={round.courseName}
        joinCode={round.joinCode} roundId={round.id} hostName={players.find(p => p.profileId === userId)?.name} />
    </View>
  );
}
