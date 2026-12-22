/** "Invite your group": one text per golfer the host added by name, with the App Store link, code and name to pick. */
import { useEffect, useState } from 'react';
import { ScrollView, Share, View } from 'react-native';
import { buildSeatInviteText } from '@/lib/roundInvite';
import { track } from '../../services/analytics';
import { Button, Sheet, Text } from '../../ui';
import { color, font, radius, space } from '../../theme/tokens';

export interface Guest { id: string; name: string }

interface Props {
  visible: boolean; onClose: () => void; guests: Guest[]; hostName?: string | null;
  courseName: string; joinCode: string; roundId: string;
}

export function InviteSheet({ visible, onClose, guests, hostName, courseName, joinCode, roundId }: Props) {
  const [sent, setSent] = useState<Record<string, boolean>>({});
  useEffect(() => { setSent({}); }, [roundId]);

  const send = async (g: Guest) => {
    try {
      const res = await Share.share({ message: buildSeatInviteText({ guestName: g.name, hostName, courseName, joinCode }) });
      if (res.action === Share.dismissedAction) return;
      setSent(s => ({ ...s, [g.id]: true }));
      track('round_invite_sent', { round_id: roundId, outcome: 'shared', guests: guests.length });
    } catch { /* share sheet unavailable */ }
  };
  const close = () => {
    track('round_invite_closed', { round_id: roundId, sent: Object.keys(sent).length, guests: guests.length });
    onClose();
  };

  return (
    <Sheet visible={visible} onClose={close} title="Invite your group">
      <Text variant="body" muted style={{ fontFamily: font.regular }}>
        Send each player their own invite. They follow their score and the bets live, and see who owes who at the end.
      </Text>
      <ScrollView style={{ maxHeight: 360 }} testID="invite-group-list">
        {guests.map((g, i) => (
          <View key={g.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.row, marginBottom: 8, padding: 8, paddingLeft: 14,
            borderRadius: radius.button, borderWidth: 1, borderColor: color.hairline, backgroundColor: color.surface }}>
            <Text variant="body" numberOfLines={1} style={{ flex: 1 }}>{g.name}</Text>
            <Button testID={`invite-send-${i}`} label={sent[g.id] ? 'Sent ✓' : 'Invite'} variant={sent[g.id] ? 'muted' : 'forest'}
              accessibilityLabel={sent[g.id] ? `Invite sent to ${g.name}, send again` : `Send invite to ${g.name}`} onPress={() => send(g)} style={{ minWidth: 100 }} />
          </View>
        ))}
      </ScrollView>
      <Text variant="caption" muted style={{ textAlign: 'center' }}>Round code {joinCode}</Text>
      <Button testID="invite-done" label={Object.keys(sent).length ? 'Done' : 'Not now'} variant="muted" onPress={close} />
    </Sheet>
  );
}
