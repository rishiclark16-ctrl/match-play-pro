/** "⋯" on someone else's message: report it (reason + details) or block its author. Its own Modal so the keyboard doesn't cover the details box. */
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BLOCK_WARNING, REPORT_DETAILS_MAX, REPORT_REASONS, REPORT_THANKS, useModeration, type ReportReason } from '../../data/moderation';
import { Button, Text } from '../../ui';
import { color, font, radius, space, touch } from '../../theme/tokens';
import type { ChatMessage } from './model';

export function ModerationSheet({ message, userId, onClose }: { message: ChatMessage | null; userId: string | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { report, block } = useModeration(userId);
  const [mode, setMode] = useState<'menu' | 'report'>('menu');
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setMode('menu'); setReason(null); setDetails(''); setBusy(false); setError(null); }, [message?.id]);

  if (!message) return null;
  const name = message.authorName.trim().split(/\s+/)[0] || 'this golfer';

  const submit = async () => {
    if (!reason) return;
    setBusy(true); setError(null);
    const res = await report({ targetType: 'watch_party_message', targetId: message.id, targetUserId: message.authorId, reason, details });
    setBusy(false);
    if (!res.success) { setError(res.error ?? null); return; }
    onClose();
    Alert.alert(REPORT_THANKS);
  };
  const confirmBlock = () => Alert.alert(`Block ${name}?`, BLOCK_WARNING, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Block', style: 'destructive', onPress: async () => {
      const res = await block(message.authorId);
      if (res.success) onClose(); else setError(res.error ?? null);
    } },
  ]);

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <Pressable style={styles.scrim} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <View testID="report-sheet" accessibilityViewIsModal onAccessibilityEscape={onClose} style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
          <Text variant="title" style={{ fontSize: 22, lineHeight: 28 }} accessibilityRole="header">{mode === 'menu' ? name : 'Report'}</Text>
          {mode === 'menu' ? (
            <>
              <Button testID="report-message" label="Report message" variant="muted" onPress={() => setMode('report')} />
              <Button testID="block-user" label={`Block ${name}`} variant="muted" onPress={confirmBlock} />
            </>
          ) : (
            <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 420 }} contentContainerStyle={{ gap: space.row }}>
              <Text variant="caption" muted>Why are you reporting this message? The person won't know it was you.</Text>
              <View accessibilityRole="radiogroup" accessibilityLabel="Reason">
                {REPORT_REASONS.map(r => (
                  <Pressable key={r.value} testID={`reason-${r.value}`} accessibilityRole="radio" accessibilityState={{ checked: reason === r.value }}
                    onPress={() => setReason(r.value)} style={[styles.reason, reason === r.value && { backgroundColor: color.limeTint }]}>
                    <Text variant="body">{r.label}</Text>
                    {reason === r.value ? <Text variant="body" tone={color.forest}>✓</Text> : null}
                  </Pressable>
                ))}
              </View>
              <TextInput accessibilityLabel="Anything else we should know? Optional" placeholder="Add details (optional)" placeholderTextColor={color.mutedText}
                value={details} onChangeText={setDetails} maxLength={REPORT_DETAILS_MAX} multiline style={styles.details} />
              <Button testID="report-submit" label="Submit" variant="forest" loading={busy} disabled={!reason} onPress={submit} />
            </ScrollView>
          )}
          {error ? <Text accessibilityRole="alert" tone={color.loss}>{error}</Text> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(15,31,23,0.45)' },
  sheet: { backgroundColor: color.ground, borderTopLeftRadius: radius.hero, borderTopRightRadius: radius.hero, padding: 20, gap: 12 },
  reason: { minHeight: touch.min + 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, borderRadius: radius.button },
  details: { minHeight: 72, borderRadius: radius.button, borderWidth: 1, borderColor: color.hairline, backgroundColor: color.surface, padding: 12, fontFamily: font.medium, fontSize: 15, color: color.ink, textAlignVertical: 'top' },
});
