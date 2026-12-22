import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../ui';
import { color, font, radius } from '../../theme/tokens';
import { pickAndUploadAvatar } from './avatar';

const initials = (name: string) => name.trim().split(/\s+/).map(w => w[0] ?? '').join('').slice(0, 2).toUpperCase() || '?';

/** Tap the photo (or initials) to choose a new one. */
export function AvatarPicker({ userId, name, url, onSaved }: { userId: string; name: string; url: string | null; onSaved: (url: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = async () => {
    setError(null);
    const r = await pickAndUploadAvatar(userId, () => setBusy(true));
    setBusy(false);
    if (r.status === 'saved') onSaved(r.url);
    else if (r.status === 'error') setError(r.message);
  };
  return (
    <View style={{ alignItems: 'center', gap: 6 }}>
      <Pressable testID="profile-avatar" accessibilityRole="button" accessibilityLabel="Change profile photo"
        accessibilityState={{ busy }} disabled={busy} onPress={change} style={styles.tap}>
        <View style={styles.circle}>
          {url ? <Image source={{ uri: url }} style={styles.image} accessibilityIgnoresInvertColors />
            : <Text style={{ fontFamily: font.extrabold, fontSize: 26, color: color.onForest }}>{initials(name)}</Text>}
          {busy ? <View style={styles.busy}><ActivityIndicator color={color.onForest} /></View> : null}
        </View>
        <Text variant="label" tone={color.forest}>{url ? 'Change photo' : 'Add photo'}</Text>
      </Pressable>
      {error ? <Text variant="caption" tone={color.loss}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tap: { alignItems: 'center', gap: 6, minHeight: 44, minWidth: 88 },
  circle: { width: 88, height: 88, borderRadius: radius.card, backgroundColor: color.forest, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  image: { width: 88, height: 88 },
  busy: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(15,31,23,0.45)', alignItems: 'center', justifyContent: 'center' },
});
