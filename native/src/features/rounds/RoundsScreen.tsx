import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth, useRoundList } from '../../data';
import { useMyRoundIds } from './useMyRoundIds';
import { DeleteRoundLink } from './DeleteRoundLink';
import { Card, Chip, EmptyState, LoadingState, ScreenHeader, Text } from '../../ui';
import { color, space } from '../../theme/tokens';
import { roundMeta } from '../home/homeModel';
import { filterRounds, groupByMonth, roundHref, type RoundsFilter } from './roundsModel';

const FILTERS: Array<[RoundsFilter, string]> = [['all', 'All'], ['live', 'Live'], ['finished', 'Finished']];

/** /rounds: every round you created or played in. */
export function RoundsScreen() {
  const router = useRouter();
  const list = useRoundList(200);
  const [filter, setFilter] = useState<RoundsFilter>('all');
  // Only the creator can delete a round.
  const { userId } = useAuth();
  const mine = useMyRoundIds(userId, list.status === 'ready' ? list.data : null);

  let body: React.ReactNode;
  if (list.status === 'loading') body = <LoadingState />;
  else if (list.status === 'error') body = <EmptyState title="Couldn't load rounds" body={list.message} actionLabel="Try again" onAction={list.retry} />;
  else {
    const shown = filterRounds(list.data, filter);
    body = shown.length === 0 ? <EmptyState title="No rounds here" body="Rounds you play show up in this list." /> : groupByMonth(shown).map(g => (
      <View key={g.title} style={{ gap: space.row }}>
        <Text variant="label" style={{ marginTop: 8 }}>{g.title}</Text>
        {g.rounds.map(r => (
          <View key={r.id}>
            {/* The testID wraps only the card, so a flow's tap never lands on Delete. */}
            <View testID={r.status === 'complete' ? 'rounds-item-finished' : 'rounds-item-live'}>
              <Card onPress={() => router.push(roundHref(r))} accessibilityLabel={`Open ${r.courseName}`}>
                <Text variant="body">{r.courseName}</Text>
                <Text variant="caption" muted>{r.status === 'active' ? 'Live · ' : ''}{roundMeta(r)}</Text>
              </Card>
            </View>
            {mine.has(r.id) ? <DeleteRoundLink testID="rounds-delete" roundId={r.id} userId={userId!} courseName={r.courseName} /> : null}
          </View>
        ))}
      </View>
    ));
  }

  return (
    <View testID="rounds-screen" style={{ flex: 1, backgroundColor: color.ground }}>
      <ScreenHeader title="All rounds" back />
      <ScrollView contentContainerStyle={{ padding: space.gutter, paddingTop: 0, gap: space.row, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={false} onRefresh={list.refresh} />}>
        <View style={{ flexDirection: 'row', gap: space.row }}>
          {FILTERS.map(([k, label]) => <Chip key={k} label={label} active={filter === k} onPress={() => setFilter(k)} />)}
        </View>
        {list.status === 'ready' && list.stale ? <Text variant="caption" muted>Offline · showing saved rounds</Text> : null}
        {body}
      </ScrollView>
    </View>
  );
}
