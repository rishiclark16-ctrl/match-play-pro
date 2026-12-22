/** "Visible to group members" switch for a saved format (web MyFormatsList / HouseGameEdit). */
import { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { Text } from '../../ui';
import { color, font, touch } from '../../theme/tokens';
import { supabase } from '../../supabase';
import { setFormatPublic } from './api';

export function PublicToggle({ userId, formatId, name, isPublic, onChange, testID }: {
  userId: string; formatId: string; name: string; isPublic: boolean; onChange: (v: boolean) => void; testID: string;
}) {
  const [value, setValue] = useState(isPublic);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => setValue(isPublic), [isPublic]);
  const toggle = async (next: boolean) => {
    setBusy(true); setFailed(false); setValue(next);
    const ok = await setFormatPublic(supabase, userId, formatId, next).catch(() => false);
    setBusy(false);
    if (ok) onChange(next); else { setValue(!next); setFailed(true); }
  };
  return (
    <View style={{ minHeight: touch.min, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: font.semibold }}>{value ? 'Visible to group members' : 'Private'}</Text>
        {failed ? <Text variant="caption" tone={color.loss}>Couldn't change it. Try again.</Text> : null}
      </View>
      <Switch testID={testID} accessibilityLabel={`Share ${name} with groups`} value={value} disabled={busy}
        onValueChange={v => void toggle(v)} trackColor={{ true: color.forest, false: color.hairline }} />
    </View>
  );
}
