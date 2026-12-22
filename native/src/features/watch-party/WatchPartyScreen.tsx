/** Spectator chat with a live score header (web: pages/WatchParty.tsx). */
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth, useRound } from '../../data';
import { useModeration, withoutBlocked } from '../../data/moderation';
import { EmptyState, LoadingState, ScreenHeader, Text } from '../../ui';
import { color, font, radius, space, touch } from '../../theme/tokens';
import { toParText } from '../leaderboard/model';
import { BODY_MAX, canView, chatRows, watchScores, type ChatMessage } from './model';
import { ModerationSheet } from './ModerationSheet';
import { useWatchChat, useWatchParty } from './useWatchParty';

export function WatchPartyScreen({ roundId }: { roundId: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { userId } = useAuth();
  const party = useWatchParty(roundId, userId);
  const chat = useWatchChat(roundId, userId, party.member);
  const { blockedIds } = useModeration(userId);
  const [input, setInput] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const [target, setTarget] = useState<ChatMessage | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const atBottom = useRef(true);
  const rows = useMemo(() => chatRows(withoutBlocked(chat.messages, blockedIds, m => m.authorId), userId), [chat.messages, blockedIds, userId]);

  const leave = async () => { if (await party.leave()) router.replace('/'); };
  const title = party.complete ? 'Watch Party Chat' : 'Watch Party';

  if (party.loading) return <Frame title={title}><LoadingState /></Frame>;
  if (party.error) return <Frame title={title}><EmptyState title="Can't join this Watch Party" body={party.error} actionLabel="Try again" onAction={party.retry} /></Frame>;
  if (!canView(party) && !party.member) {
    return <Frame title={title}><EmptyState title="Can't join this Watch Party" body="You need to be friends with a player to watch." actionLabel="Go home" onAction={() => router.replace('/')} /></Frame>;
  }

  const send = async () => {
    const body = input.trim();
    if (!body || chat.sending) return;
    setInput(''); setSendError(null); atBottom.current = true;
    if (!(await chat.send(body, party.complete))) { setInput(body); setSendError("Couldn't send. Try again."); }
  };

  return (
    <KeyboardAvoidingView testID="watch-party-screen" behavior="padding" style={{ flex: 1, backgroundColor: color.ground }}>
      <ScreenHeader title={title} back right={!party.complete && party.member ? (
        <Pressable testID="watch-leave" accessibilityRole="button" accessibilityLabel="Leave watch party" onPress={leave}
          style={{ minHeight: touch.min, minWidth: touch.min, alignItems: 'center', justifyContent: 'center' }}>
          <Text variant="label" tone={color.forest}>Leave</Text>
        </Pressable>
      ) : null} />
      {party.member || party.complete ? <ScoreHeader roundId={roundId} watching={party.watching} complete={party.complete} /> : null}
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" style={{ flex: 1 }}
        onScroll={e => { const { layoutMeasurement: l, contentOffset: o, contentSize: c } = e.nativeEvent; atBottom.current = c.height - o.y - l.height < 60; }}
        scrollEventThrottle={64}
        onContentSizeChange={() => { if (atBottom.current) scroll.current?.scrollToEnd({ animated: false }); }}
        contentContainerStyle={{ paddingHorizontal: space.gutter, paddingVertical: 12, gap: 6 }}>
        {!rows.length && !party.complete ? <Text variant="body" muted style={{ textAlign: 'center', marginTop: 24, fontFamily: font.regular }}>No messages yet. The players see this chat when the round ends.</Text> : null}
        {rows.map((m, i) => (
          <View key={m.id}>
            {m.divider ? <Text variant="caption" muted style={{ textAlign: 'center', marginVertical: 8 }}>{m.divider}</Text> : null}
            <View style={{ flexDirection: 'row', justifyContent: m.self ? 'flex-end' : 'flex-start', alignItems: 'flex-end' }}>
              <View style={{ maxWidth: '75%', alignItems: m.self ? 'flex-end' : 'flex-start' }}>
                {m.showSender ? <Text variant="caption" muted>{m.authorName.split(' ')[0]}{m.isPlayer ? ' 🏌️' : ''}{m.time ? `  ${m.time}` : ''}</Text> : null}
                <View accessible accessibilityLabel={`${m.self ? 'You' : m.authorName.split(' ')[0]}: ${m.body}`} style={[styles.bubble, { backgroundColor: m.self ? color.forest : color.muted }]}>
                  <Text variant="body" tone={m.self ? color.onForest : color.ink} style={{ fontFamily: font.regular }}>{m.body}</Text>
                </View>
              </View>
              {!m.self ? (
                <Pressable testID={`moderation-menu-${i}`} accessibilityRole="button" accessibilityLabel={`More options for ${m.authorName.split(' ')[0]}'s message`}
                  onPress={() => setTarget(m)} style={{ minWidth: touch.min, minHeight: touch.min, alignItems: 'center', justifyContent: 'center' }}>
                  <Text variant="body" muted allowFontScaling={false}>⋯</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ))}
      </ScrollView>
      <View style={{ paddingHorizontal: space.gutter, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 12), gap: 4, borderTopWidth: 1, borderTopColor: color.hairline }}>
        {sendError ? <Text accessibilityRole="alert" tone={color.loss}>{sendError}</Text> : null}
        <View style={{ flexDirection: 'row', gap: space.row }}>
          <TextInput testID="watch-input" accessibilityLabel="Message" placeholder="Say something..." placeholderTextColor={color.mutedText}
            value={input} onChangeText={setInput} maxLength={BODY_MAX} returnKeyType="send" onSubmitEditing={send} style={styles.input} />
          <Pressable testID="watch-send" accessibilityRole="button" accessibilityLabel="Send message" disabled={!input.trim() || chat.sending} onPress={send}
            style={[styles.send, (!input.trim() || chat.sending) && { opacity: 0.4 }]}>
            <Text variant="body" allowFontScaling={false} tone={color.onForest}>➤</Text>
          </Pressable>
        </View>
      </View>
      <ModerationSheet message={target} userId={userId} onClose={() => setTarget(null)} />
    </KeyboardAvoidingView>
  );
}

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  return <View testID="watch-party-screen" style={{ flex: 1, backgroundColor: color.ground }}><ScreenHeader title={title} back />{children}</View>;
}

/** Mounted only once the round is readable (member, or round over). */
function ScoreHeader({ roundId, watching, complete }: { roundId: string; watching: number; complete: boolean }) {
  const { state } = useRound(roundId);
  if (state.status !== 'ready') return null;
  const { round, players, scores } = state.data;
  const { rows, currentHole } = watchScores(round, players, scores);
  return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: color.hairline, paddingBottom: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.gutter, gap: 8 }}>
        <Text variant="body" numberOfLines={1} style={{ flex: 1 }}>{round.courseName}</Text>
        <Text variant="label" tone={color.forest}>{complete ? 'Final' : '● Live'}</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.gutter, gap: space.row, paddingVertical: 8 }}>
        {rows.map(r => (
          <View key={r.id} accessible accessibilityLabel={`${r.name}, ${r.thru ? `${toParText(r.toPar)}, ${r.strokes} strokes` : 'not started'}`} style={styles.tile}>
            <Text variant="caption" numberOfLines={1}>{r.name.split(' ')[0]}</Text>
            <Text variant="body" tone={r.toPar < 0 ? color.forest : color.ink}>{r.thru ? `${toParText(r.toPar)} (${r.strokes})` : '–'}</Text>
          </View>
        ))}
      </ScrollView>
      <Text variant="caption" muted style={{ paddingHorizontal: space.gutter }}>
        {complete ? `${round.holes} holes complete` : `Hole ${currentHole} of ${round.holes}`} · {watching} watching
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: { borderRadius: radius.card, paddingHorizontal: 14, paddingVertical: 8 },
  input: { flex: 1, minHeight: touch.min + 4, borderRadius: radius.pill, backgroundColor: color.surface, borderWidth: 1, borderColor: color.hairline, paddingHorizontal: 16, fontFamily: font.medium, fontSize: 15, color: color.ink },
  send: { width: touch.min + 4, height: touch.min + 4, borderRadius: radius.pill, backgroundColor: color.forest, alignItems: 'center', justifyContent: 'center' },
  tile: { minWidth: 84, alignItems: 'center', backgroundColor: color.surface, borderRadius: radius.button, borderWidth: 1, borderColor: color.hairline, paddingHorizontal: 10, paddingVertical: 8 },
});
