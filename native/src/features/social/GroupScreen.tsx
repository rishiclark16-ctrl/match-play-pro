/** One group: members, the running tab with settle-up, edit and delete. */
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../../data';
import { supabase } from '../../supabase';
import { Card, LoadingState, ScreenHeader, Text } from '../../ui';
import { color, space } from '../../theme/tokens';
import { loadGroups } from './groups';
import { useLoad } from './hooks';
import { GroupActions } from '../groups/GroupActions';
import { GroupTab } from '../groups/GroupTab';
import { Notice, PersonRow, SectionLabel } from './parts';
import { GroupHouseGameCard } from '../builder/GroupHouseGameCard';
import { GroupFormatCard } from '../builder/GroupFormatCard';

export function GroupScreen({ id }: { id: string }) {
  const router = useRouter();
  const { userId } = useAuth();
  const group = useLoad(userId && `${userId}:${id}`, async () => (await loadGroups(supabase, userId!, id))[0] ?? null);
  const g = group.data;

  return (
    <View testID="group-screen" style={{ flex: 1, backgroundColor: color.ground }}>
      <ScreenHeader title={g?.name ?? 'Group'} back />
      {!g && !group.failed ? <LoadingState /> : (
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
          <SectionLabel>House game</SectionLabel>
          <GroupHouseGameCard groupId={id} />
          {userId && <GroupTab groupId={id} groupName={g?.name ?? 'Your group'} userId={userId} />}
          <SectionLabel>Group format</SectionLabel>
          <GroupFormatCard groupId={id} />
          {g && userId && <GroupActions group={g} userId={userId} onChanged={group.reload} />}
        </ScrollView>
      )}
    </View>
  );
}
