import { RefreshControl, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card, EmptyState, HeroCard, LoadingState, Money, Text } from '../../ui';
import { color, radius, space } from '../../theme/tokens';
import { useStats } from './useStats';
import { SeasonLeaderboard } from './SeasonLeaderboard';
import { buildStatsView, type StatTile } from './statsModel';

export function StatsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const s = useStats();

  let body: React.ReactNode;
  if (s.status === 'loading') body = <LoadingState />;
  else if (s.status === 'error') body = <EmptyState title="Couldn't load stats" body={s.message} actionLabel="Try again" onAction={s.retry} />;
  else {
    const v = buildStatsView(s.data);
    body = v.empty ? (
      <EmptyState title="No rounds yet" body="Finish a round and your stats show up here." />
    ) : (
      <>
        {s.stale ? <Text variant="caption" muted>Offline · showing saved stats</Text> : null}
        <HeroCard>
          <View testID="stats-money" accessible accessibilityLabel={`All-time money ${v.money.label}`}>
            <Text variant="label" tone={color.onForestMuted}>All-time money</Text>
            <Money amount={v.money.amount} adjustsFontSizeToFit variant="display" tone={v.money.amount >= 0 ? color.lime : color.onForest} />
          </View>
        </HeroCard>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.row }}>
          {v.tiles.map(t => <Tile key={t.key} t={t} />)}
        </View>
        <Card>
          <Text variant="label" accessibilityRole="header">Scoring</Text>
          {v.distribution.map(b => (
            <View key={b.key} accessible accessibilityLabel={`${b.label}: ${b.count}`} testID={`stats-dist-${b.key}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 }}>
              <Text maxFontSizeMultiplier={1.4} style={{ minWidth: 72 }}>{b.label}</Text>
              <View style={{ flex: 1, height: 10, borderRadius: radius.pill, backgroundColor: color.muted, overflow: 'hidden' }}>
                <View style={{ width: `${Math.round(b.share * 100)}%`, height: '100%', backgroundColor: color.forest }} />
              </View>
              <Text maxFontSizeMultiplier={1.4} style={{ minWidth: 36, textAlign: 'right' }}>{b.count}</Text>
            </View>
          ))}
        </Card>
        {v.records.length ? <Text variant="label" accessibilityRole="header">Records</Text> : null}
        {v.records.map(r => (
          <Card key={r.key}>
            <Text variant="caption" muted>{r.label}</Text>
            <Text variant="body">{r.value}</Text>
            {r.sub ? <Text variant="caption" muted>{r.sub}</Text> : null}
          </Card>
        ))}
      </>
    );
  }

  return (
    <ScrollView testID="stats-screen" style={{ flex: 1, backgroundColor: color.ground }}
      contentContainerStyle={{ padding: space.gutter, paddingTop: insets.top + 12, gap: space.section, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={false} onRefresh={s.refresh} tintColor={color.forest} />}>
      <Text variant="title" accessibilityRole="header">Stats</Text>
      {body}
      <SeasonLeaderboard />
      <Card testID="stats-all-rounds" onPress={() => router.push('/rounds')} accessibilityLabel="All rounds">
        <Text variant="body">All rounds</Text>
        <Text variant="caption" muted>Every round you've played</Text>
      </Card>
    </ScrollView>
  );
}

function Tile({ t }: { t: StatTile }) {
  return (
    <View testID={`stats-tile-${t.key}`} accessible accessibilityLabel={`${t.label} ${t.value}${t.sub ? `, ${t.sub}` : ''}`}
      style={{ flexBasis: '48%', flexGrow: 1, backgroundColor: color.surface, borderRadius: radius.card, borderWidth: 1, borderColor: color.hairline, padding: 14, gap: 2 }}>
      <Text variant="caption" muted>{t.label}</Text>
      <Text variant="title" numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 26, lineHeight: 32 }}>{t.value}</Text>
      {t.sub ? <Text variant="caption" muted>{t.sub}</Text> : null}
    </View>
  );
}
