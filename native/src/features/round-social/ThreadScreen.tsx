/**
 * Round chat (/round/:id/chat) and round comments (/round/:id/comments).
 * App Review 1.2: ⋯ on others' posts reports or blocks; blocked authors are hidden.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../data';
import { useBlockedIds, withoutBlocked } from '../../data/moderation';
import { uniqueChannelName } from '../../data/scoreQueue';
import { supabase } from '../../supabase';
import { EmptyState, LoadingState, ScreenHeader, Text } from '../../ui';
import { color, font, radius, space, touch } from '../../theme/tokens';
import { ModerationSheet, type Subject } from '../social/ModerationSheet';
import { MoreButton } from '../social/parts';
import { BODY_MAX, THREAD_TABLE, deletePost, loadPosts, sendPost, singleFlight, timeAgo, type Post, type ThreadKind } from './data';

function useThread(kind: ThreadKind, roundId: string) {
  const [state, setState] = useState<{ posts: Post[] | null; failed: boolean }>({ posts: null, failed: false });
  const reload = useCallback(async () => {
    try {
      const posts = await loadPosts(supabase, kind, roundId);
      setState({ posts, failed: false });
    } catch {
      setState((s) => ({ posts: s.posts, failed: true }));
    }
  }, [kind, roundId]);
  useEffect(() => {
    reload();
    const ch = supabase.channel(uniqueChannelName(`${THREAD_TABLE[kind]}:${roundId}`))
      .on('postgres_changes', { event: '*', schema: 'public', table: THREAD_TABLE[kind], filter: `round_id=eq.${roundId}` }, () => { reload(); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [kind, roundId, reload]);
  return { ...state, reload };
}

export function ThreadScreen({ kind, roundId }: { kind: ThreadKind; roundId: string }) {
  const insets = useSafeAreaInsets();
  const { userId } = useAuth();
  const { posts, failed, reload } = useThread(kind, roundId);
  const blockedIds = useBlockedIds(userId);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [subject, setSubject] = useState<Subject | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const chat = kind === 'chat';
  const title = chat ? 'Round chat' : 'Comments';
  const noun = chat ? 'message' : 'comment';
  const shown = posts && withoutBlocked(posts, blockedIds, (p) => p.authorId);

  const draftRef = useRef(draft);
  draftRef.current = draft;
  const send = useMemo(() => singleFlight(async () => {
    const body = draftRef.current.trim();
    if (!body || !userId) return;
    setBusy(true); setError(null);
    const r = await sendPost(supabase, kind, roundId, userId, body);
    setBusy(false);
    if (r.success) { setDraft(''); reload(); } else setError(r.error ?? null);
  }), [kind, roundId, userId, reload]);
  const remove = async (id: string) => {
    if (!userId) return;
    setError(null);
    if (await deletePost(supabase, kind, id, userId)) reload();
    else setError("Couldn't delete. Try again.");
  };

  return (
    <KeyboardAvoidingView testID={`round-${kind}-screen`} behavior="padding" style={{ flex: 1, backgroundColor: color.ground }}>
      <ScreenHeader title={title} back />
      {!shown ? (failed
        ? <View style={{ flex: 1 }}><EmptyState title={`Couldn't load the ${chat ? 'chat' : 'comments'}`} body="Check your signal." actionLabel="Try again" onAction={reload} /></View>
        : <View style={{ flex: 1 }}><LoadingState /></View>
      ) : (
        <ScrollView ref={scroll} style={{ flex: 1 }} keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
          contentContainerStyle={{ paddingHorizontal: space.gutter, paddingVertical: 12, gap: 8 }}>
          {!shown.length ? (
            <Text variant="body" muted style={{ textAlign: 'center', marginTop: 24, fontFamily: font.regular }}>
              {chat ? 'No messages yet. Start the conversation.' : 'No comments yet. Be first.'}
            </Text>
          ) : null}
          {shown.map((p, i) => {
            const mine = p.authorId === userId;
            const first = p.authorName.split(' ')[0];
            return (
              <View key={p.id} testID={`post-${i}`} style={styles.post}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="caption" muted>{mine ? 'You' : first} · {timeAgo(p.createdAt)}</Text>
                  <Text variant="body" style={{ fontFamily: font.regular }}>{p.body}</Text>
                </View>
                {mine ? (
                  <Pressable testID={`post-delete-${i}`} accessibilityRole="button" accessibilityLabel={`Delete your ${noun}`}
                    onPress={() => remove(p.id)} style={styles.tap}>
                    <Text allowFontScaling={false} style={{ color: color.mutedText, fontSize: 16 }}>✕</Text>
                  </Pressable>
                ) : (
                  <MoreButton testID={`post-more-${i}`} label={`More options for ${first}'s ${noun}`}
                    onPress={() => setSubject({ target: { targetType: chat ? 'round_message' : 'round_comment', targetId: p.id, targetUserId: p.authorId }, name: p.authorName, noun })} />
                )}
              </View>
            );
          })}
        </ScrollView>
      )}
      <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        {error ? <Text accessibilityRole="alert" tone={color.loss}>{error}</Text> : null}
        <View style={{ flexDirection: 'row', gap: space.row }}>
          <TextInput testID="post-input" accessibilityLabel={chat ? 'Message' : 'Comment'} placeholder={chat ? 'Message your group...' : 'Add a comment...'}
            placeholderTextColor={color.mutedText} value={draft} onChangeText={setDraft} maxLength={BODY_MAX} returnKeyType="send"
            onSubmitEditing={send} style={styles.input} />
          <Pressable testID="post-send" accessibilityRole="button" accessibilityLabel={`Send ${noun}`} disabled={!draft.trim() || busy} onPress={send}
            style={[styles.send, (!draft.trim() || busy) && { opacity: 0.4 }]}>
            <Text variant="body" allowFontScaling={false} tone={color.onForest}>➤</Text>
          </Pressable>
        </View>
      </View>
      <ModerationSheet subject={subject} userId={userId} onClose={() => setSubject(null)} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  post: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, minHeight: touch.min, backgroundColor: color.surface, borderRadius: radius.button, borderWidth: 1, borderColor: color.hairline, paddingLeft: 14, paddingVertical: 8 },
  tap: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
  bar: { paddingHorizontal: space.gutter, paddingTop: 8, gap: 4, borderTopWidth: 1, borderTopColor: color.hairline },
  input: { flex: 1, minHeight: touch.min + 4, borderRadius: radius.pill, backgroundColor: color.surface, borderWidth: 1, borderColor: color.hairline, paddingHorizontal: 16, fontFamily: font.medium, fontSize: 15, color: color.ink },
  send: { width: touch.min + 4, height: touch.min + 4, borderRadius: radius.pill, backgroundColor: color.forest, alignItems: 'center', justifyContent: 'center' },
});
