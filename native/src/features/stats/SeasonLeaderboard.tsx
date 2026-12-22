/** This season against your friends; tap one for the all-time head to head. */
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { supabase } from '../../supabase';
import { formatMoney } from '../../engine';
import { useAuth } from '../../data';
import { Card, Money, Text } from '../../ui';
import { touch } from '../../theme/tokens';
import { useLoad } from '../social/hooks';
import { Notice, SectionLabel } from '../social/parts';
import { loadHeadToHead, loadSeason, type Rival } from './season';

const COLLAPSED = 3;

export function SeasonLeaderboard() {
  const { userId } = useAuth();
  const season = useLoad(userId, () => loadSeason(supabase, userId!));
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  if (!userId) return null;
  const rivals = season.data;
  const total = (rivals ?? []).reduce((s, r) => s + r.net, 0);
  return (
    <View testID="season-leaderboard" style={{ gap: 8 }}>
      <SectionLabel>{`${new Date().getFullYear()} season`}</SectionLabel>
      {!rivals ? <Notice title={season.failed ? "Couldn't load the season" : 'Loading…'} onRetry={season.failed ? season.reload : undefined} />
        : rivals.length === 0 ? <Notice title="The table is wide open" body="Play money rounds with friends and your season standings show up here." />
          : (
            <Card>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', minHeight: 32, alignItems: 'center' }}>
                <Text variant="caption" muted>Your net against friends</Text>
                <Money amount={total} />
              </View>
              {(all ? rivals : rivals.slice(0, COLLAPSED)).map((r, n) => (
                <Row key={r.id} n={n} rival={r} userId={userId} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} />
              ))}
              {rivals.length > COLLAPSED && (
                <Pressable accessibilityRole="button" accessibilityLabel={all ? 'Show less' : `${rivals.length - COLLAPSED} more`} onPress={() => setAll(!all)} style={{ minHeight: touch.min, alignItems: 'center', justifyContent: 'center' }}>
                  <Text variant="label">{all ? 'Show less' : `${rivals.length - COLLAPSED} more`}</Text>
                </Pressable>
              )}
            </Card>
          )}
    </View>
  );
}

function Row({ rival, n, userId, open, onToggle }: { rival: Rival; n: number; userId: string; open: boolean; onToggle: () => void }) {
  return (
    <View>
      <Pressable testID={`season-rival-${n}`} accessibilityRole="button" accessibilityState={{ expanded: open }}
        accessibilityLabel={`${n + 1}, ${rival.name}, ${formatMoney(rival.net)}`} onPress={onToggle}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 }}>
        <Text variant="caption" muted maxFontSizeMultiplier={1.4} style={{ minWidth: 18 }}>{`${n + 1}`}</Text>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1}>{rival.name}</Text>
          <Text variant="caption" muted>{`${rival.rounds} ${rival.rounds === 1 ? 'round' : 'rounds'} together`}</Text>
        </View>
        <Money amount={rival.net} />
      </Pressable>
      {open && <HeadToHead userId={userId} other={rival.id} />}
    </View>
  );
}

function HeadToHead({ userId, other }: { userId: string; other: string }) {
  const h = useLoad(`${userId}:${other}`, () => loadHeadToHead(supabase, userId, other));
  const d = h.data;
  return (
    <View testID="head-to-head" style={{ paddingLeft: 28, paddingBottom: 6 }}>
      <Text variant="caption" muted>
        {!d ? (h.failed ? "Couldn't load your record." : 'Loading…')
          : d.rounds === 0 ? 'No money rounds head to head yet.'
            : `All time: ${d.wins}W · ${d.losses}L${d.pushes ? ` · ${d.pushes} even` : ''} · ${formatMoney(d.net)}`}
      </Text>
    </View>
  );
}
