/**
 * Group screen: the saved format assigned to the group. Web: GroupFormatAssignmentCard
 * (assign / remove, from my public formats) and "Use this game" (a private copy in My games).
 * Only the owner can open a group, so no owner check here; RLS enforces it.
 */
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Button, Card, Sheet, Text } from '../../ui';
import { color, font } from '../../theme/tokens';
import { supabase } from '../../supabase';
import { useAuth } from '../../data';
import { usePaywall, useSubscription } from '../subscription';
import { assignGroupFormat, cloneFormat, loadGroupFormat, removeGroupFormat, type GroupFormat } from './api';
import { useFormats } from './useFormats';

export function GroupFormatCard({ groupId }: { groupId: string }) {
  const router = useRouter();
  const { userId } = useAuth();
  const sub = useSubscription();
  const paywall = usePaywall();
  const { formats, reload } = useFormats();
  const [assigned, setAssigned] = useState<GroupFormat | null | undefined>(undefined);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);

  const load = useCallback(() => loadGroupFormat(supabase, groupId).then(setAssigned, () => setAssigned(null)), [groupId]);
  useFocusEffect(useCallback(() => { void load(); void reload(); }, [load, reload]));
  if (assigned === undefined || !userId) return null;

  const run = async (action: () => Promise<boolean>, done: string | null, failed: string) => {
    setBusy(true); setMessage(null);
    const ok = await action().catch(() => false);
    setBusy(false);
    if (!ok) setMessage({ text: failed, failed: true }); else if (done) setMessage({ text: done, failed: false });
  };
  const assign = (formatId: string) => {
    setPicking(false);
    void run(async () => { const ok = await assignGroupFormat(supabase, userId, groupId, formatId); if (ok) await load(); return ok; },
      null, "Couldn't assign it. Try again.");
  };
  const use = () => {
    if (!sub.isPro) { paywall.open('Saved formats'); return; }
    const f = assigned!.format;
    void run(async () => !!(await cloneFormat(supabase, userId, f.id)), `"${f.name}" saved to your formats`, "Couldn't save the format.");
  };
  const shared = formats.filter(f => f.isPublic);

  return (
    <Card testID="group-format" style={{ gap: 8 }}>
      {assigned ? (
        <>
          <Text style={{ fontFamily: font.bold }}>{assigned.format.name}</Text>
          <Text variant="caption" muted>{assigned.format.activePrimitives.length} rules</Text>
          <Button testID="group-format-use" label="Use this game" variant="forest" loading={busy} disabled={sub.loading} onPress={use} />
          <Button testID="group-format-change" label="Change" variant="muted" disabled={busy} onPress={() => setPicking(true)} />
          <Button testID="group-format-remove" label="Remove" variant="muted" disabled={busy}
            onPress={() => void run(async () => { const ok = await removeGroupFormat(supabase, assigned.assignmentId); if (ok) await load(); return ok; }, null, "Couldn't remove it. Try again.")} />
        </>
      ) : (
        <>
          <Text variant="caption" muted>No format assigned to this group.</Text>
          <Button testID="group-format-assign" label="Assign a format" variant="muted" loading={busy} onPress={() => setPicking(true)} />
        </>
      )}
      {message ? <Text variant="caption" tone={message.failed ? color.loss : color.forest} accessibilityLiveRegion="polite">{message.text}</Text> : null}
      <Sheet visible={picking} onClose={() => setPicking(false)} title="Group format">
        <View style={{ gap: 8 }}>
          {shared.map((f, i) => (
            <Card key={f.id} testID={`group-format-pick-${i}`} onPress={() => assign(f.id)} accessibilityLabel={`Assign ${f.name}`}>
              <Text style={{ fontFamily: font.bold }}>{f.name}</Text>
            </Card>
          ))}
          {!shared.length ? (
            <>
              <Text muted>Only formats visible to group members can be assigned. Turn that on in My games.</Text>
              <Button testID="group-format-my-games" label="Open My games" variant="forest"
                onPress={() => { setPicking(false); router.push('/my-formats' as never); }} />
            </>
          ) : null}
        </View>
      </Sheet>
    </Card>
  );
}
