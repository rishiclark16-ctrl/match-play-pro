import { useState } from 'react';
import { Alert, Share, View } from 'react-native';
import { supabase } from '../../supabase';
import { track } from '../../services/analytics';
import { Card, Text } from '../../ui';
import { shareAppInvite } from './invite';

export function InviteRow({ userId }: { userId: string | null }) {
  const [busy, setBusy] = useState(false);
  const invite = async () => {
    if (busy) return;
    setBusy(true);
    // Without the profile (no signal) the link still goes out, just without name and code.
    let me: { full_name: string | null; friend_code: string | null } | null = null;
    try {
      if (userId) me = (await supabase.from('profiles').select('full_name, friend_code').eq('id', userId).maybeSingle()).data;
    } catch { /* share without them */ }
    const outcome = await shareAppInvite(me?.full_name, me?.friend_code, c => Share.share(c));
    track('invite_shared', { outcome, surface: 'home' });
    if (outcome === 'failed') Alert.alert("Couldn't open sharing. Try again.");
    setBusy(false);
  };
  return (
    <View testID="home-invite">
      <Card onPress={invite} accessibilityLabel="Invite friends to MATCH">
        <Text variant="body">Invite your group</Text>
        <Text variant="caption" muted>Send the app and your friend code</Text>
      </Card>
    </View>
  );
}
