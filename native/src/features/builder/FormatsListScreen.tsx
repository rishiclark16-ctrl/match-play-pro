/** My games: the user's saved AI formats; tap to edit, + to build one. Port of web MyFormatsList. */
import { ScrollView, View } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Button, Card, HeroCard, LoadingState, ScreenHeader, Text } from '../../ui';
import { color, font, space } from '../../theme/tokens';
import { buildConfig, summarizeScoringConfig } from '@/engine/HouseGameEngine';
import { useFormats } from './useFormats';
import { PublicToggle } from './PublicToggle';
import { useAuth } from '../../data';

export function FormatsListScreen() {
  const router = useRouter();
  const { userId } = useAuth();
  const { formats, loading, failed, reload, setFormats } = useFormats();
  useFocusEffect(useCallback(() => { void reload(); }, [reload]));
  const build = () => router.push('/my-formats/new' as never);
  return (
    <View testID="formats-screen" style={{ flex: 1, backgroundColor: color.ground }}>
      <ScreenHeader title="My games" subtitle="AI Game Builder" back />
      {loading ? <LoadingState /> : (
        <ScrollView contentContainerStyle={{ padding: space.gutter, gap: 10, paddingBottom: 40 }}>
          <HeroCard style={{ gap: 6 }}>
            <Text variant="title" tone={color.onForest}>{formats.length === 0 ? 'No games yet' : 'Your games, ready to load'}</Text>
            <Text tone={color.onForestMuted}>{formats.length === 0
              ? 'Describe your Saturday game in plain English and MATCH builds the rules.'
              : 'Pick any of these in the Games step when you set up a round.'}</Text>
          </HeroCard>
          {failed && <Text tone={color.loss}>Couldn't load your games. Check your signal.</Text>}
          {formats.map((f, i) => {
            let summary = '';
            try { summary = summarizeScoringConfig(buildConfig(f.activePrimitives), 2).join(" · "); } catch { summary = ''; }
            return (
              <View key={f.id} style={{ gap: 4 }}>
                <Card testID={`format-item-${i}`} accessibilityLabel={`Edit ${f.name}`} onPress={() => router.push(`/my-formats/${f.id}/edit` as never)}>
                  <Text style={{ fontFamily: font.bold }}>{f.name}</Text>
                  <Text variant="caption" muted numberOfLines={2}>{summary || `${f.activePrimitives.length} rules`}</Text>
                </Card>
                {userId ? (
                  <View style={{ paddingHorizontal: 4 }}>
                    <PublicToggle testID={`format-public-${i}`} userId={userId} formatId={f.id} name={f.name} isPublic={!!f.isPublic}
                      onChange={v => setFormats(all => all.map(x => (x.id === f.id ? { ...x, isPublic: v } : x)))} />
                  </View>
                ) : null}
              </View>
            );
          })}
          <Button testID="formats-build" label="Build a new game" variant="forest" onPress={build} />
        </ScrollView>
      )}
    </View>
  );
}
