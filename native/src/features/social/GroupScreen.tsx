/** One group: members and the running tab. The ledger is read-only here (settle up on the web app). */
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../../data';
import { supabase } from '../../supabase';
import { Card, LoadingState, Money, ScreenHeader, Text } from '../../ui';
import { color, font, space } from '../../theme/tokens';
import { loadGroups, loadLedger } from './groups';
import { shortDate } from './feed';
import { useLoad } from './hooks';
import { Notice, PersonRow, SectionLabel } from './parts';

export function GroupScreen({ id }: { id: string }) {
  const router = useRouter();
  const { userId } = useAuth();
  const group = useLoad(userId && `${userId}:${id}`, async () => (await loadGroups(supabase, userId!, id))[0] ?? null);
  const ledger = useLoad(id, () => loadLedger(supabase, id));
  const g = group.data;

  return (
    <View testID="group-screen" style={{ flex: 1, backgroundColor: color.ground }}>
      <ScreenHeader title={g?.name ?? 'Group'} back />
      {!g && !group.failed && !ledger.data ? <LoadingState /> : (
        <ScrollView contentContainerStyle={{ padding: space.gutter, gap: 10, paddingBottom: 40 }}>
          {!g && group.failed && <Notice title="Couldn't load this group" body="Check your signal." onRetry={group.reload} />}
          {g && (
            <>
              <SectionLabel>Members</SectionLabel>
              <Card>
                {g.members.length === 0 && <Text muted>No members yet.</Text>}
                {g.members.map((m) => (
                  <PersonRow key={m.id} name={m.profileId === userId ? 'You' : m.name} sub={m.profileId ? undefined : 'Guest'}
                    onPress={m.profileId && m.profileId !== userId ? () => router.push(`/profile/${m.profileId}` as never) : undefined} />
                ))}
              </Card>
            </>
          )}
          <SectionLabel>Running tab</SectionLabel>
          {!ledger.data ? (ledger.failed
            ? <Notice title="Couldn't load the tab" body="Check your signal." onRetry={ledger.reload} />
            : <Notice title="Loading…" />)
            : ledger.data.balances.length === 0 ? <Notice title="Nothing on the tab" body="Add a finished round to this group to start one." />
              : (
                <>
                  <Card>
                    {ledger.data.balances.map((b) => (
                      <View key={b.profileId} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44 }}>
                        <View style={{ flex: 1 }}>
                          <Text>{b.name}</Text>
                          <Text variant="caption" muted>{b.rounds} {b.rounds === 1 ? 'round' : 'rounds'}</Text>
                        </View>
                        <Money amount={b.net} />
                      </View>
                    ))}
                  </Card>
                  <SectionLabel>Rounds</SectionLabel>
                  {ledger.data.history.map((r) => (
                    <Card key={r.roundId} style={{ gap: 4 }}>
                      <Text style={{ fontFamily: font.bold }}>{r.courseName}</Text>
                      <Text variant="caption" muted>{shortDate(r.date)}</Text>
                      {r.lines.map((l, i) => (
                        <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text variant="caption">{l.name}</Text>
                          <Money amount={l.amount} />
                        </View>
                      ))}
                    </Card>
                  ))}
                </>
              )}
        </ScrollView>
      )}
    </View>
  );
}
