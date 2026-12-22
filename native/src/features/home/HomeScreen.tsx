import { unregisterDeviceToken } from '../push';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth, useRoundList, type RoundSummary } from '../../data';
import { Text, Card, Button, HeroCard, HeroTile, EmptyState, LoadingState } from '../../ui';
import { color, space } from '../../theme/tokens';
import { splitHome, roundMeta, homeCounts } from './homeModel';
import { HomeCountsStrip } from './HomeCountsStrip';
import { InviteRow } from './InviteRow';
import { FollowedSections } from './FollowedSections';
import { useFollowedRounds } from './useFollowedRounds';
import { useMyRounds } from '../rounds/useMyRoundIds';
import { DeleteRoundLink } from '../rounds/DeleteRoundLink';
import { ScanButton } from '../qr/ScanButton';
import { TourModal } from '../tutorial/TourModal';
import { APP_STEPS } from '../tutorial/copy';
import { useTour } from '../tutorial/useTour';

export function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { signOut, userId } = useAuth();
  // Right after onboarding only, and once ever.
  const { tour } = useLocalSearchParams<{ tour?: string }>();
  const appTour = useTour('app', userId, tour === '1');
  const list = useRoundList();
  const followed = useFollowedRounds(userId);
  const { ids: mine, loaded: mineLoaded } = useMyRounds(userId, list.status === 'ready' ? list.data : null);
  const deleteLink = (r: RoundSummary, testID: string) =>
    userId && mine.has(r.id) ? <DeleteRoundLink testID={testID} roundId={r.id} userId={userId} courseName={r.courseName} /> : null;
  const open = (id: string) => router.push({ pathname: '/round/[id]', params: { id } });

  let body: React.ReactNode;
  if (list.status === 'loading') body = <LoadingState />;
  else if (list.status === 'error') body = <EmptyState title="Couldn't load rounds" body={list.message} actionLabel="Try again" onAction={list.retry} />;
  else {
    const { live, recent } = splitHome(list.data);
    const counts = mineLoaded ? homeCounts(list.data, mine, followed.watching.length) : null;
    body = (
      <>
        {list.stale ? <Text variant="caption" muted>Offline · showing saved rounds</Text> : null}
        {live ? <View><LiveHero round={live} onPress={() => open(live.id)} />{deleteLink(live, 'home-delete-live')}</View> : null}
        {counts ? <HomeCountsStrip counts={counts} /> : null}
        <View testID="home-join">
          <Card onPress={() => router.push('/join')} accessibilityLabel="Join a round with a code">
            <Text variant="body">Join a round</Text>
            <Text variant="caption" muted>Got a code from a friend?</Text>
          </Card>
        </View>
        <ScanButton testID="home-scan-qr" />
        <View testID="home-tournament">
          <Card onPress={() => router.push('/tournament/new')} accessibilityLabel="Tournament. Every group, one leaderboard">
            <Text variant="body">Tournament</Text>
            <Text variant="caption" muted>Every group, one leaderboard</Text>
          </Card>
        </View>
        <InviteRow userId={userId} />
        <FollowedSections followed={followed} userId={userId} />
        {recent.length ? <Text variant="label" style={{ marginTop: 8 }}>Recent</Text> : null}
        {recent.map(r => (
          <View key={r.id}>
            <View testID={r.status === 'active' ? 'round-card-live' : 'round-card'}>
              <Card onPress={() => open(r.id)} accessibilityLabel={`Open ${r.courseName}`}>
                <Text variant="body">{r.courseName}</Text>
                <Text variant="caption" muted>{roundMeta(r)}</Text>
              </Card>
            </View>
            {deleteLink(r, 'home-delete')}
          </View>
        ))}
        {!live && !recent.length ? <EmptyState title="No rounds yet" body="Tap Say the round to start one." /> : null}
      </>
    );
  }

  return (
    <View testID="home-screen" style={{ flex: 1, backgroundColor: color.ground }}>
      <ScrollView
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => { list.refresh(); followed.refresh(); }} tintColor={color.forest} />}
        contentContainerStyle={{ padding: space.gutter, paddingTop: Math.max(insets.top, 20) + 8, gap: space.row, paddingBottom: 32 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text variant="title" accessibilityRole="header" style={{ flex: 1 }}>Rounds</Text>
          <Pressable testID="sign-out" accessibilityRole="button" accessibilityLabel="Sign out" onPress={async () => { await unregisterDeviceToken(); await signOut(); }}
            style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-end' }}>
            <Text variant="label" tone={color.forest}>Sign out</Text>
          </Pressable>
        </View>
        <Pressable testID="home-composer" accessibilityRole="button" accessibilityLabel="Start a round: say the course, players and bet"
          onPress={() => router.push('/play')} style={({ pressed }) => pressed && { opacity: 0.9 }}>
          <Card>
            <Text variant="body">🎙 Say the round</Text>
            <Text variant="caption" muted>"Sonoma with Jack and Mike, $5 Nassau"</Text>
          </Card>
        </Pressable>
        <Pressable testID="home-setup-by-hand" accessibilityRole="button" accessibilityLabel="Set up a round by hand"
          onPress={() => router.push('/new-round')} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'center' }}>
          <Text variant="label" tone={color.forest}>Set up by hand</Text>
        </Pressable>
        {body}
        {__DEV__ ? (
          <View style={{ gap: space.row, marginTop: 16 }}>
            <Button label="Demo round" variant="muted" onPress={() => open('demo')} />
            <Button label="Engine check" variant="muted" onPress={() => router.push('/engine-check')} />
            <Button label="UI kit" variant="muted" onPress={() => router.push('/dev/ui')} />
          </View>
        ) : null}
      </ScrollView>
      <TourModal visible={appTour.visible} steps={APP_STEPS} lastLabel="Let's Play! ⛳" onClose={appTour.close} />
    </View>
  );
}

function LiveHero({ round, onPress }: { round: RoundSummary; onPress: () => void }) {
  return (
    <Pressable testID="round-card-live" accessibilityRole="button" accessibilityLabel={`Open live round at ${round.courseName}`}
      onPress={onPress} style={({ pressed }) => pressed && { opacity: 0.9 }}>
      <HeroCard>
        <Text variant="label" tone={color.lime}>Live round</Text>
        <Text variant="title" tone={color.onForest} numberOfLines={1}>{round.courseName}</Text>
        <Text variant="caption" tone={color.onForestMuted} numberOfLines={1}>{round.playerNames.join(', ')}</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          <HeroTile lime>
            <Text variant="label" tone={color.forest}>Thru</Text>
            <Text variant="score" tone={color.forest}>{round.thru}</Text>
          </HeroTile>
          <HeroTile style={{ flex: 1, justifyContent: 'center' }}>
            <Text variant="body" tone={color.onForest}>Keep scoring ›</Text>
          </HeroTile>
        </View>
      </HeroCard>
    </Pressable>
  );
}
