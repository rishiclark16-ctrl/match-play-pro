/** Friends tab: scan a friend's code, show yours, and handle a `friends?add=CODE` link. */
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '../../data';
import { Button } from '../../ui';
import { space } from '../../theme/tokens';
import { MyCodeSheet } from '../friends/MyCodeSheet';
import { parseQr } from './parse';
import { ScanButton } from './ScanButton';
import { useAddFriend } from './useAddFriend';

export function FriendQrActions({ onAdded }: { onAdded?: () => void }) {
  const router = useRouter();
  const { userId } = useAuth();
  const { add: addParam } = useLocalSearchParams<{ add?: string }>();
  const { add, ready } = useAddFriend();
  const [open, setOpen] = useState(false);
  const handled = useRef<string | null>(null);

  useEffect(() => {
    const t = addParam ? parseQr(addParam) : null;
    if (!ready || !t || handled.current === t.code) return;
    handled.current = t.code;
    router.setParams({ add: undefined });
    add(t.code).then(ok => { if (ok) onAdded?.(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per link
  }, [addParam, ready]);

  return (
    <View style={{ flexDirection: 'row', gap: space.row }}>
      <View style={{ flex: 1 }}>
        <ScanButton testID="friend-scan-qr" label="Scan QR" bare="friend" hint="Point at your friend's QR code." onFriendAdded={onAdded} />
      </View>
      <View testID="friend-my-qr" style={{ flex: 1 }}>
        <Button label="My QR code" variant="muted" onPress={() => setOpen(true)} />
      </View>
      {open && userId ? <MyCodeSheet userId={userId} onClose={() => setOpen(false)} /> : null}
    </View>
  );
}
