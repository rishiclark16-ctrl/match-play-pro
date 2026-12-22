/** Host side: show the round's join code as a QR code. */
import { useState } from 'react';
import { Pressable } from 'react-native';
import { Sheet, Text } from '../../ui';
import { color, font, touch } from '../../theme/tokens';
import { joinQrValue } from './parse';
import { QrCode } from './QrCode';

export function JoinQrLink({ joinCode }: { joinCode: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Pressable testID="scorecard-join-qr" accessibilityRole="button" accessibilityLabel="Show round QR code" onPress={() => setOpen(true)}
      style={{ minHeight: touch.min, justifyContent: 'center' }}>
      <Text variant="label" tone={color.forest} style={{ fontSize: 14, fontFamily: font.bold }}>Show QR</Text>
      <Sheet visible={open} onClose={() => setOpen(false)} title="Join this round">
        <QrCode testID="join-qr" value={joinQrValue(joinCode)} label={`QR code for round code ${joinCode}`} />
        <Text variant="title" style={{ textAlign: 'center', letterSpacing: 6 }}>{joinCode}</Text>
        <Text variant="caption" muted style={{ textAlign: 'center' }}>Scan in MATCH, or enter the code under Join a round.</Text>
      </Sheet>
    </Pressable>
  );
}
