/** Friends tab: scan a friend's code, show yours, and handle a `friends?add=CODE` link. */
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { supabase } from '../../supabase';
import { useAuth } from '../../data';
import { Button, Sheet, Text } from '../../ui';
import { space } from '../../theme/tokens';
import { friendQrValue, parseQr } from './parse';
import { QrCode } from './QrCode';
import { ScanButton } from './ScanButton';
import { useAddFriend } from './useAddFriend';

export function FriendQrActions({ onAdded }: { onAdded?: () => void }) {
  const router = useRouter();
  const { userId } = useAuth();
  const { add: addParam } = useLocalSearchParams<{ add?: string }>();
  const { add, ready } = useAddFriend();
  const [code, setCode] = useState<string | null>(null);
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

  const show = async () => {
    setOpen(true);
    if (!userId) return;
    const { data } = await supabase.from('profiles').select('friend_code').eq('id', userId).maybeSingle();
    setCode((data as { friend_code?: string | null } | null)?.friend_code ?? null);
  };

  return (
    <View style={{ flexDirection: 'row', gap: space.row }}>
      <View style={{ flex: 1 }}>
        <ScanButton testID="friend-scan-qr" label="Scan QR" bare="friend" hint="Point at your friend's QR code." onFriendAdded={onAdded} />
      </View>
      <View testID="friend-my-qr" style={{ flex: 1 }}>
        <Button label="My QR code" variant="muted" onPress={show} />
      </View>
      <Sheet visible={open} onClose={() => setOpen(false)} title="Your friend code">
        {code ? (
          <>
            <QrCode testID="friend-qr" value={friendQrValue(code)} label={`QR code for friend code ${code}`} />
            <Text variant="title" style={{ textAlign: 'center', letterSpacing: 4 }}>{code}</Text>
            <Text variant="caption" muted style={{ textAlign: 'center' }}>Scan to add as friend.</Text>
          </>
        ) : <Text variant="body" muted>Loading your code…</Text>}
      </Sheet>
    </View>
  );
}
