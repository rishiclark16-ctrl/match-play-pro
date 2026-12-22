/** Reactions and the comments link under a feed card. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../../supabase';
import { Sheet, Text } from '../../ui';
import { color, font, radius, touch } from '../../theme/tokens';
import { REACTIONS, loadReactions, reactionToggler, saveReaction, summarize, type ReactionRow, type ReactionType } from './data';

/** Reactions for every round on screen, one request. Optimistic; a failed save is reverted. */
export function useFeedReactions(rounds: { roundId: string }[] | null, me: string) {
  const [rows, setRows] = useState<ReactionRow[]>([]);
  // The newest rows, updated before the re-render, for taps that come quickly.
  const latest = useRef<ReactionRow[]>([]);
  const write = useCallback((next: (r: ReactionRow[]) => ReactionRow[]) => {
    latest.current = next(latest.current);
    setRows(latest.current);
  }, []);
  useEffect(() => {
    let cancelled = false;
    if (rounds?.length) loadReactions(supabase, rounds.map((r) => r.roundId)).then((r) => { if (!cancelled) write(() => r); }, () => {});
    return () => { cancelled = true; };
  }, [rounds, write]);
  const tap = useMemo(() => reactionToggler({
    read: () => latest.current,
    write,
    save: (roundId, type, on) => saveReaction(supabase, roundId, me, type, on),
  }), [me, write]);
  const toggle = useCallback((roundId: string, type: ReactionType) => { void tap(roundId, me, type); }, [tap, me]);
  return { rows, toggle };
}

export function FeedSocial({ roundId, index, me, rows, onToggle, comments }: {
  roundId: string; index: number; me: string; rows: ReactionRow[]; comments: number;
  onToggle: (roundId: string, type: ReactionType) => void;
}) {
  const router = useRouter();
  const [picking, setPicking] = useState(false);
  const given = summarize(rows, roundId, me);
  return (
    <View style={styles.bar}>
      {given.map((r) => (
        <Pressable key={r.type} testID={`reaction-${index}-${r.type}`} accessibilityRole="button" accessibilityState={{ selected: r.mine }}
          accessibilityLabel={`${r.label}, ${r.count}`} onPress={() => onToggle(roundId, r.type)} style={styles.hit}>
          <View style={[styles.pill, r.mine && { backgroundColor: color.limeTint }]}>
            <Text style={styles.text}>{r.icon} {r.count}</Text>
          </View>
        </Pressable>
      ))}
      <Pressable testID={`react-${index}`} accessibilityRole="button" accessibilityLabel="Add a reaction" onPress={() => setPicking(true)} style={styles.hit}>
        <View style={styles.pill}><Text style={styles.text}>＋ React</Text></View>
      </Pressable>
      <View style={{ flex: 1 }} />
      <Pressable testID={`comments-${index}`} accessibilityRole="button" accessibilityLabel={comments ? `Comments, ${comments}` : 'Comments'}
        onPress={() => router.push(`/round/${roundId}/comments` as never)} style={styles.hit}>
        <Text style={[styles.text, { color: color.forest }]}>{comments ? `Comments (${comments})` : 'Comment'}</Text>
      </Pressable>
      <Sheet visible={picking} onClose={() => setPicking(false)} title="React">
        <View style={styles.grid}>
          {REACTIONS.map((r) => {
            const on = given.some((g) => g.type === r.type && g.mine);
            return (
              <Pressable key={r.type} testID={`react-pick-${r.type}`} accessibilityRole="button" accessibilityLabel={r.label} accessibilityState={{ selected: on }}
                onPress={() => { setPicking(false); onToggle(roundId, r.type); }} style={[styles.choice, on && { backgroundColor: color.limeTint }]}>
                <Text style={{ fontSize: 24, lineHeight: 30 }}>{r.icon}</Text>
                <Text variant="caption">{r.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, borderTopWidth: 1, borderTopColor: color.hairline, paddingTop: 4 },
  hit: { minHeight: touch.min, minWidth: touch.min, justifyContent: 'center', alignItems: 'center' },
  pill: { backgroundColor: color.muted, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  text: { fontFamily: font.semibold, fontSize: 13, color: color.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { width: '31%', minHeight: 72, borderRadius: radius.button, backgroundColor: color.muted, alignItems: 'center', justifyContent: 'center', gap: 2 },
});
