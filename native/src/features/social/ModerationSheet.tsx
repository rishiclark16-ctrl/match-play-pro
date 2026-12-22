/**
 * "⋯" on someone else's content: Report, and Block / Unblock the person.
 * One sheet with steps (not stacked modals, which iOS handles badly). Screens own it,
 * so it survives the reported card disappearing when its author is blocked.
 */
import { useState } from 'react';
import { StyleSheet, Pressable, View } from 'react-native';
import { supabase } from '../../supabase';
import { Button, Text } from '../../ui';
import { color, font, radius } from '../../theme/tokens';
import { Field, FormSheet } from './parts';
import {
  BLOCK_WARNING, REPORT_DETAILS_MAX, REPORT_REASONS, REPORT_THANKS, blockUser, firstName, reportContent, unblockUser, useBlockedIds,
  type ReportReason, type ReportTarget,
} from '../../data/moderation';

export interface Subject { target: ReportTarget; name: string | null; noun: string }

export function ModerationSheet({ subject, userId, onClose, onChanged }: {
  subject: Subject | null; userId: string | null; onClose: () => void; onChanged?: () => void;
}) {
  const blockedIds = useBlockedIds(userId);
  const [step, setStep] = useState<'menu' | 'report' | 'sent' | 'block'>('menu');
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => { setStep('menu'); setReason(null); setDetails(''); setBusy(false); setError(null); onClose(); };
  if (!subject) return null;
  const person = subject.target.targetUserId ?? null;
  const name = firstName(subject.name);
  const blocked = !!person && blockedIds.has(person);

  const run = async (action: () => Promise<{ success: boolean; error?: string }>, done: () => void) => {
    setBusy(true); setError(null);
    const r = await action();
    setBusy(false);
    if (r.success) done(); else setError(r.error ?? 'Something went wrong. Try again.');
  };
  const submit = () => reason && run(() => reportContent(supabase, userId, { ...subject.target, reason, details }), () => setStep('sent'));
  const block = () => run(() => blockUser(supabase, userId, person!), () => { close(); onChanged?.(); });
  const unblock = () => run(() => unblockUser(supabase, userId, person!), () => { close(); onChanged?.(); });

  const title = step === 'block' ? `Block ${name}?` : step === 'menu' ? name : 'Report';
  return (
    <FormSheet visible onClose={close} title={title}>
      {step === 'menu' && (
        <View style={{ gap: 10 }}>
          <Button testID="moderation-report" label={`Report ${subject.noun}`} variant="muted" onPress={() => setStep('report')} />
          {person && (blocked
            ? <Button testID="moderation-unblock" label={`Unblock ${name}`} variant="muted" loading={busy} onPress={unblock} />
            : <Button testID="moderation-block" label={`Block ${name}`} variant="muted" onPress={() => setStep('block')} />)}
        </View>
      )}
      {step === 'report' && (
        <View style={{ gap: 8 }}>
          <Text variant="caption" muted>Why are you reporting this {subject.noun}? The person won't know it was you.</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel="Reason">
            {REPORT_REASONS.map((r) => {
              const on = reason === r.value;
              return (
                <Pressable key={r.value} testID={`report-reason-${r.value}`} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={r.label}
                  onPress={() => setReason(r.value)} style={[styles.reason, on && { backgroundColor: color.limeTint }]}>
                  <Text style={{ fontFamily: on ? font.bold : font.regular }}>{r.label}</Text>
                  <Text style={{ color: color.forest, fontFamily: font.bold }}>{on ? '✓' : ''}</Text>
                </Pressable>
              );
            })}
          </View>
          <Field label="Anything else we should know? (optional)" placeholder="Add details (optional)" value={details}
            onChangeText={setDetails} maxLength={REPORT_DETAILS_MAX} />
          <Button testID="report-submit" label="Submit" variant="forest" disabled={!reason} loading={busy} onPress={submit} />
        </View>
      )}
      {step === 'sent' && (
        <View style={{ gap: 12 }}>
          <Text testID="report-thanks">{REPORT_THANKS}</Text>
          <Button testID="report-done" label="Done" variant="forest" onPress={close} />
        </View>
      )}
      {step === 'block' && (
        <View style={{ gap: 10 }}>
          <Text>{BLOCK_WARNING}</Text>
          <Button testID="block-confirm" label="Block" loading={busy} onPress={block} style={{ backgroundColor: color.loss }} />
          <Button label="Cancel" variant="muted" onPress={() => setStep('menu')} />
        </View>
      )}
      {error && <Text accessibilityRole="alert" tone={color.loss} accessibilityLiveRegion="polite">{error}</Text>}
    </FormSheet>
  );
}

const styles = StyleSheet.create({
  reason: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, borderRadius: radius.button },
});
