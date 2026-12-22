/** Manual setup, Games step: pick one of the user's saved AI formats (played as a house game). */
import { useEffect, useRef } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Card, Text } from '../../ui';
import { color, font, radius, touch } from '../../theme/tokens';
import type { PersonalGameFormat } from '@/types/houseGame';
import { useFormats } from './useFormats';

export function SavedFormatPicker({ selectedId, initialId, onSelect }: {
  selectedId: string | null; initialId?: string; onSelect: (f: PersonalGameFormat | null) => void;
}) {
  const router = useRouter();
  const { formats, loading } = useFormats();
  const applied = useRef(false);
  useEffect(() => {
    if (applied.current || loading || !initialId) return;
    applied.current = true;
    const f = formats.find(x => x.id === initialId);
    if (f) onSelect(f);
  }, [loading, formats, initialId, onSelect]);
  if (loading) return null;
  return (
    <View style={{ gap: 8 }}>
      <Text variant="label">My games</Text>
      {formats.map((f, i) => {
        const on = f.id === selectedId;
        return (
          <Card key={f.id} testID={`setup-format-${i}`}>
            <Pressable accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={`Play ${f.name}`}
              onPress={() => onSelect(on ? null : f)} style={{ minHeight: touch.min, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: font.bold }}>{f.name}</Text>
                <Text variant="caption" muted>{f.activePrimitives.length} rules</Text>
              </View>
              <View style={{ width: 26, height: 26, borderRadius: radius.pill, borderWidth: 2, borderColor: color.forest, backgroundColor: on ? color.forest : 'transparent' }} />
            </Pressable>
          </Card>
        );
      })}
      <Pressable testID="setup-format-build" accessibilityRole="button" onPress={() => router.push({ pathname: '/my-formats/new', params: { returnTo: '/new-round' } } as never)}
        style={{ minHeight: touch.min, justifyContent: 'center' }}>
        <Text tone={color.forest} style={{ fontFamily: font.semibold }}>+ Build a game with AI</Text>
      </Pressable>
    </View>
  );
}
