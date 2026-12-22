/**
 * "Scan QR code": a round code goes to `onJoinCode` (default: the join screen),
 * a friend code sends a friend request.
 */
import { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from '../../ui';
import type { QrTarget } from './parse';
import { QrScanner } from './QrScanner';
import { useAddFriend } from './useAddFriend';

interface Props {
  testID: string;
  label?: string;
  /** What a bare 6-character code means here. */
  bare?: 'join' | 'friend';
  hint?: string;
  onJoinCode?: (code: string) => void;
  onFriendAdded?: () => void;
}

export function ScanButton({ testID, label = 'Scan QR code', bare = 'join', hint = "Point at a round's or a friend's QR code.", onJoinCode, onFriendAdded }: Props) {
  const router = useRouter();
  const { add } = useAddFriend();
  const [open, setOpen] = useState(false);

  const scanned = async (t: QrTarget) => {
    setOpen(false);
    const kind = t.kind === 'code' ? bare : t.kind;
    if (kind === 'join') {
      if (onJoinCode) onJoinCode(t.code);
      else router.push({ pathname: '/join', params: { code: t.code } });
    } else if (await add(t.code)) onFriendAdded?.();
  };

  return (
    <View testID={testID}>
      <Button label={label} variant="muted" onPress={() => setOpen(true)} />
      <QrScanner visible={open} hint={hint} onClose={() => setOpen(false)} onScan={scanned} />
    </View>
  );
}
