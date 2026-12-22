import { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Text } from '../../ui';
import { color } from '../../theme/tokens';
import { uploadAvatar } from './data';

/** Pick a square photo (iOS crop) and upload it in the background. */
export function PhotoStep({ userId, preview, onPicked }: { userId: string; preview: string | null; onPicked: (uri: string) => void }) {
  const [error, setError] = useState<string | null>(null);
  const pick = async () => {
    setError(null);
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.7 });
      const asset = res.canceled ? null : res.assets[0];
      if (!asset) return;
      onPicked(asset.uri);
      // Don't hold the golfer up: they can continue while it uploads.
      uploadAvatar(userId, asset.uri, asset.mimeType).then(ok => { if (!ok) setError("Photo upload failed. Tap the photo to try again."); });
    } catch {
      setError("Couldn't open your photos.");
    }
  };
  return (
    <View style={{ alignItems: 'center', gap: 12 }}>
      <Pressable testID="onboarding-photo" accessibilityRole="button" accessibilityLabel={preview ? 'Change profile photo' : 'Add profile photo'} onPress={pick}>
        <View style={[styles.frame, !preview && styles.empty]}>
          {preview ? <Image source={{ uri: preview }} style={styles.image} /> : <Text variant="body" muted>Tap to add</Text>}
        </View>
      </Pressable>
      {error ? <Text variant="caption" tone={color.loss} accessibilityLiveRegion="polite">{error}</Text> : null}
    </View>
  );
}
const styles = StyleSheet.create({
  frame: { width: 160, height: 160, borderRadius: 28, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: color.surface },
  empty: { borderWidth: 2, borderStyle: 'dashed', borderColor: color.dash },
  image: { width: '100%', height: '100%' },
});
