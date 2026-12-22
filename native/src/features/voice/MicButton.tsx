import { ActivityIndicator, Pressable, View } from 'react-native';
import { Text } from '../../ui';
import { color, font, radius, touch } from '../../theme/tokens';
import type { SpeechPhase } from '../../services/speech';

/** 44pt+ mic toggle: tap to talk, tap again to stop. */
export function MicButton({ phase, onPress, label = 'Say it', testID, wide }: {
  phase: SpeechPhase; onPress: () => void; label?: string; testID?: string; wide?: boolean;
}) {
  const rec = phase === 'recording';
  const busy = phase === 'transcribing';
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} disabled={busy}
      accessibilityLabel={rec ? 'Stop recording' : busy ? 'Listening' : label} accessibilityState={{ busy }}
      style={{ minWidth: touch.min, minHeight: touch.min, paddingHorizontal: wide ? 16 : 0, borderRadius: radius.pill,
        backgroundColor: rec ? color.loss : color.forest, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}>
      {busy ? <ActivityIndicator color={color.onForest} /> : <Text allowFontScaling={false} tone={color.onForest}>{rec ? '■' : '🎙'}</Text>}
      {wide ? (
        <View><Text tone={color.onForest} style={{ fontFamily: font.semibold, fontWeight: '600' }}>{rec ? 'Stop' : busy ? 'Listening…' : label}</Text></View>
      ) : null}
    </Pressable>
  );
}
