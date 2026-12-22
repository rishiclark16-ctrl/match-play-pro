/** Social tab: Feed, Upcoming, Friends, Groups. */
import { useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '../../data';
import { supabase } from '../../supabase';
import { ScreenHeader } from '../../ui';
import { color, space } from '../../theme/tokens';
import { loadFeed, loadUpcoming } from './feed';
import { loadFriends } from './friends';
import { loadGroups } from './groups';
import { useLoad } from './hooks';
import { FeedTab } from './FeedTab';
import { UpcomingTab } from './UpcomingTab';
import { FriendsTab } from './FriendsTab';
import { GroupsTab } from './GroupsTab';
import { ModerationSheet, type Subject } from './ModerationSheet';
import { Segmented } from './parts';
import { useBlockedIds, withoutBlocked } from '../../data/moderation';

const TABS = ['feed', 'upcoming', 'friends', 'groups'] as const;
type Tab = (typeof TABS)[number];
const asTab = (v: unknown): Tab | null => (TABS.includes(v as Tab) ? (v as Tab) : null);

export function SocialScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string; add?: string }>();
  const { userId } = useAuth();
  const [tab, setTab] = useState<Tab>(asTab(params.tab) ?? 'feed');
  useEffect(() => { const t = asTab(params.tab); if (t) setTab(t); }, [params.tab]);
  const [subject, setSubject] = useState<Subject | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const blockedIds = useBlockedIds(userId);

  const me = userId ?? '';
  const feed = useLoad(userId, () => loadFeed(supabase, me));
  const upcoming = useLoad(userId, () => loadUpcoming(supabase, me));
  const friends = useLoad(userId, () => loadFriends(supabase, me));
  const groups = useLoad(userId, () => loadGroups(supabase, me));
  const active = { feed, upcoming, friends, groups }[tab];

  const feedItems = useMemo(() => feed.data && withoutBlocked(feed.data, blockedIds, (i) => i.creatorId), [feed.data, blockedIds]);

  if (!userId) return null;
  const openProfile = (id: string) => router.push(`/profile/${id}` as never);
  const refresh = async () => { setRefreshing(true); await active.reload(); setRefreshing(false); };
  const requests = friends.data?.requests.filter((r) => !blockedIds.has(r.id)).length ?? 0;

  return (
    <View testID="social-screen" style={{ flex: 1, backgroundColor: color.ground }}>
      <ScreenHeader title="Social" />
      <View style={{ paddingHorizontal: space.gutter }}>
        <Segmented<Tab> value={tab} onChange={setTab} options={[
          { id: 'feed', label: 'Feed' }, { id: 'upcoming', label: 'Upcoming' },
          { id: 'friends', label: requests ? `Friends (${requests})` : 'Friends' }, { id: 'groups', label: 'Groups' },
        ]} />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ padding: space.gutter, gap: 10, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={color.forest} />}>
        {tab === 'feed' && <FeedTab items={feedItems}
          failed={feed.failed} onRetry={feed.reload} userId={userId} openProfile={openProfile} onMore={setSubject} />}
        {tab === 'upcoming' && <UpcomingTab rounds={upcoming.data && withoutBlocked(upcoming.data, blockedIds, (r) => r.creatorId)}
          failed={upcoming.failed} onRetry={upcoming.reload} userId={userId}
          friends={withoutBlocked(friends.data?.friends ?? [], blockedIds, (f) => f.id).map((f) => ({ id: f.id, name: f.fullName ?? 'Friend', handicap: f.handicap }))} />}
        {tab === 'friends' && <FriendsTab data={friends.data} failed={friends.failed} reload={friends.reload} userId={userId}
          blockedIds={blockedIds} openProfile={openProfile} onMore={setSubject} addCode={params.add} />}
        {tab === 'groups' && <GroupsTab groups={groups.data} failed={groups.failed} reload={groups.reload} userId={userId}
          friends={withoutBlocked(friends.data?.friends ?? [], blockedIds, (f) => f.id)}
          openGroup={(id) => router.push(`/groups/${id}` as never)} />}
      </ScrollView>
      <ModerationSheet subject={subject} userId={userId} onClose={() => setSubject(null)} onChanged={() => { feed.reload(); friends.reload(); }} />
    </View>
  );
}
