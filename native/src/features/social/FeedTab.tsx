import { Pressable, StyleSheet, View } from 'react-native';
import { formatGameType } from '@/lib/formatGameType';
import { Card, Chip, Text } from '../../ui';
import { FeedSocial, useFeedReactions } from '../round-social/FeedSocial';
import { color, font, touch } from '../../theme/tokens';
import { shortDate, type FeedItem } from './feed';
import { MoreButton, Notice, SectionLabel } from './parts';
import type { Subject } from './ModerationSheet';

export function FeedTab({ items, failed, onRetry, userId, openProfile, onMore }: {
  items: FeedItem[] | null; failed: boolean; onRetry: () => void; userId: string;
  openProfile: (id: string) => void; onMore: (s: Subject) => void;
}) {
  const reactions = useFeedReactions(items, userId);
  if (!items) return failed
    ? <Notice title="Couldn't load the feed" body="Check your signal." onRetry={onRetry} />
    : <Notice title="Loading…" />;
  if (!items.length) return <Notice title="No rounds yet" body="Finished rounds from you and your friends show up here." />;
  return (
    <>
      <SectionLabel>Recent rounds</SectionLabel>
      {items.map((item, n) => (
        <Card key={item.roundId} testID={`feed-item-${n}`} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: font.bold, fontSize: 17 }}>{item.courseName}</Text>
              <Text variant="caption" muted>
                {shortDate(item.completedAt)} · Posted by {item.creatorId === userId ? 'you' : item.creatorName}
                {item.participantIds.includes(userId) ? ' · You played' : ''}
              </Text>
            </View>
            {item.creatorId !== userId && (
              <MoreButton testID={`feed-more-${n}`} label={`More options for ${item.creatorName}'s round`}
                onPress={() => onMore({ target: { targetType: 'feed_round', targetId: item.roundId, targetUserId: item.creatorId }, name: item.creatorName, noun: 'round' })} />
            )}
          </View>
          {item.games.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {item.games.map((g) => <Chip key={g} label={formatGameType(g)} />)}
            </View>
          )}
          {item.scores.slice(0, 4).map((s, i) => {
            const me = s.profileId === userId;
            const link = !!s.profileId && !me;
            const who = me ? 'You' : s.name.split(' ')[0];
            const spoken = `${i + 1}, ${who}, ${s.total}${s.holesPlayed < item.holes ? `, thru ${s.holesPlayed}` : ''}`;
            const line = (
              <>
                <Text variant="label" style={{ minWidth: 20 }}>{i + 1}</Text>
                <Text style={{ flex: 1, color: color.ink }} numberOfLines={1}>{who}</Text>
                {s.holesPlayed < item.holes && <Text variant="caption" muted>thru {s.holesPlayed}  </Text>}
                <Text style={{ fontFamily: font.extrabold, fontVariant: ['tabular-nums'] }}>{s.total}</Text>
              </>
            );
            return link ? (
              <Pressable key={s.playerId} accessibilityRole="link" accessibilityLabel={spoken} onPress={() => openProfile(s.profileId!)} style={styles.score}>{line}</Pressable>
            ) : <View key={s.playerId} accessible accessibilityLabel={spoken} style={styles.score}>{line}</View>;
          })}
          <FeedSocial roundId={item.roundId} index={n} me={userId} rows={reactions.rows} onToggle={reactions.toggle} comments={item.comments} />
        </Card>
      ))}
    </>
  );
}
const styles = StyleSheet.create({ score: { flexDirection: 'row', alignItems: 'center', minHeight: touch.min, gap: 4 } });
