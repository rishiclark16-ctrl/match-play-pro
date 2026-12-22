import { Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { useRoundTournamentId } from '../../data/tournament';
import { Text } from '../../ui';
import { color, touch } from '../../theme/tokens';

/** Link from a round to its tournament leaderboard; nothing when it isn't in one. */
export function TournamentButton({ roundId }: { roundId: string }) {
  const router = useRouter();
  const id = useRoundTournamentId(roundId);
  if (!id) return null;
  return (
    <Pressable testID="scorecard-tournament" accessibilityRole="button" accessibilityLabel="Tournament leaderboard"
      onPress={() => router.push({ pathname: '/tournament/[id]', params: { id } })}
      style={{ minHeight: touch.min, minWidth: touch.min, justifyContent: 'center' }}>
      <Text variant="label" tone={color.forest}>🏆 Tournament</Text>
    </Pressable>
  );
}
