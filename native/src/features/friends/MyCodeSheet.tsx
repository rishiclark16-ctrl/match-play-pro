/** My friend code as a QR code and text. */
import { Share, View } from 'react-native';
import { supabase } from '../../supabase';
import { Button, Sheet, Text } from '../../ui';
import { useLoad } from '../social/hooks';
import { Notice } from '../social/parts';
import { buildInviteText } from '@/lib/inviteFriends';
import { friendQrValue } from '../qr/parse';
import { QrCode } from '../qr/QrCode';

export function MyCodeSheet({ userId, onClose }: { userId: string; onClose: () => void }) {
  const me = useLoad(userId, async () => {
    const { data, error } = await supabase.from('profiles').select('friend_code, full_name').eq('id', userId).maybeSingle();
    if (error) throw error;
    return data as { friend_code: string | null; full_name: string | null } | null;
  });
  const code = me.data?.friend_code;
  return (
    <Sheet visible onClose={onClose} title="My friend code">
      {!code ? <Notice title={me.failed ? "Couldn't load your code" : 'Loading…'} onRetry={me.failed ? me.reload : undefined} /> : (
        <View style={{ alignItems: 'center', gap: 12 }}>
          <QrCode testID="my-qr" value={friendQrValue(code)} label={`QR code for friend code ${code}`} />
          <Text variant="score" testID="my-friend-code" selectable>{code}</Text>
          <Text variant="caption" muted>Scan with the camera to add me, or type the code.</Text>
          <Button label="Share invite" variant="forest" style={{ alignSelf: 'stretch' }}
            onPress={() => { Share.share({ message: buildInviteText(me.data?.full_name, code) }).catch(() => {}); }} />
        </View>
      )}
    </Sheet>
  );
}
