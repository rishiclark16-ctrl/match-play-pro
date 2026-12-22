/** "Friends playing now" and "Watching live", as on the web Home. */
import { Image, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, Card, Text } from '../../ui';
import { color, space } from '../../theme/tokens';
import { watchAsSpectator } from '../join/joinData';
import { followedMeta, type FollowedRound } from './followed';
import type { Followed } from './useFollowedRounds';

export function FollowedSections({ followed, userId }: { followed: Followed; userId: string | null }) {
  const router = useRouter();
  const open = (id: string) => router.push({ pathname: '/round/[id]', params: { id } });
  const spectate = async (id: string) => {
    if (userId) await watchAsSpectator(id, userId);
    open(id);
  };
  // A round you're already watching is listed once, under friends.
  const watching = followed.watching.filter(w => !followed.friends.some(f => f.roundId === w.roundId));
  return (
    <>
      {followed.friends.length ? <Text variant="label" style={{ marginTop: 8 }}>Friends playing now</Text> : null}
      {followed.friends.map((r, i) => (
        <View key={r.roundId} style={{ gap: space.row }}>
          <View testID={`friend-live-${i}`}>
            <Card onPress={() => spectate(r.roundId)} accessibilityLabel={`Follow ${r.creatorName} at ${r.courseName}`}>
              <RoundLine round={r} />
            </Card>
          </View>
          <Button testID={`friend-watch-${i}`} label="Watch party" variant="muted" accessibilityLabel={`Watch party at ${r.courseName}`}
            onPress={() => router.push({ pathname: '/watch/[roundId]', params: { roundId: r.roundId } })} />
        </View>
      ))}
      {watching.length ? <Text variant="label" style={{ marginTop: 8 }}>Watching live</Text> : null}
      {watching.map(r => (
        <Card key={r.roundId} testID="watching-card" onPress={() => open(r.roundId)} accessibilityLabel={`Watch ${r.courseName}`}>
          <RoundLine round={r} />
        </Card>
      ))}
    </>
  );
}

function RoundLine({ round }: { round: FollowedRound }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.row }}>
      {round.creatorAvatar ? (
        <Image source={{ uri: round.creatorAvatar }} style={{ width: 44, height: 44, borderRadius: 14 }} />
      ) : (
        <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: color.muted, alignItems: 'center', justifyContent: 'center' }}>
          <Text variant="body" tone={color.forest}>{round.creatorName.charAt(0).toUpperCase()}</Text>
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text variant="body" numberOfLines={1}>{round.courseName}</Text>
        <Text variant="caption" muted numberOfLines={1}>{followedMeta(round)}</Text>
      </View>
    </View>
  );
}
