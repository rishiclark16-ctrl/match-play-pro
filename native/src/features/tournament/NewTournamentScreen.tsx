/** Start a tournament, or put your group into one with its code. */
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createTournament, defaultPayouts, lookupTournament, setRoundTournament } from '@/lib/tournament/api';
import type { TournamentFormat } from '@/lib/tournament/types';
import { useMyLiveRounds } from '../../data/tournament';
import { Button, ScreenHeader, Text } from '../../ui';
import { color, space } from '../../theme/tokens';
import { ChipRow, Field, RoundPicker } from './parts';
import { FIELD_SIZES, FORMATS, cleanCode, cleanFee, parseFee, payoutLines } from './model';

const OFFLINE = "Couldn't reach MATCH. Try again.";

export function NewTournamentScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const rounds = useMyLiveRounds();
  const [mode, setMode] = useState<'start' | 'join'>('start');
  const [name, setName] = useState('');
  const [format, setFormat] = useState<TournamentFormat>('net');
  const [fee, setFee] = useState('20');
  const [field, setField] = useState(8);
  const [code, setCode] = useState('');
  const [roundId, setRoundId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Set when the tournament was made but the round couldn't be added. */
  const [created, setCreated] = useState<string | null>(null);

  const entryFee = parseFee(fee);
  const payouts = defaultPayouts(field);
  const open = (id: string) => router.replace({ pathname: '/tournament/[id]', params: { id } });

  const run = async (work: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await work(); } catch { setError(OFFLINE); }
    setBusy(false);
  };

  const start = () => run(async () => {
    if (!name.trim()) { setError('Give the tournament a name.'); return; }
    const made = await createTournament({ name, format, entryFee, payouts });
    if (!made.ok) { setError(made.error); return; }
    if (roundId) {
      const linked = await setRoundTournament(roundId, made.value.joinCode);
      // Don't create a second one on retry: show why, then offer to open the one made.
      if (!linked.ok) { setCreated(made.value.id); setError(linked.error); return; }
    }
    open(made.value.id);
  });

  const join = () => run(async () => {
    if (!roundId) { setError('Pick your round first.'); return; }
    const found = await lookupTournament(code);
    if (!found.ok) { setError(found.error); return; }
    const linked = await setRoundTournament(roundId, code);
    if (!linked.ok) { setError(linked.error); return; }
    open(found.value.id);
  });

  return (
    <KeyboardAvoidingView testID="tournament-new" behavior="padding" style={{ flex: 1, backgroundColor: color.ground }}>
      <ScreenHeader title="Tournament" subtitle="Every group, one leaderboard" back />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: 24, gap: space.section }}>
        <ChipRow options={[{ id: 'start', label: 'Start one' }, { id: 'join', label: 'I have a code' }]} value={mode}
          onChange={m => { setMode(m); setError(null); }} />
        {mode === 'start' ? (
          <>
            <Field label="Name" testID="tournament-name" value={name} onChangeText={v => setName(v.slice(0, 80))}
              placeholder="Member-guest, Myrtle trip…" />
            <View style={{ gap: space.row }}>
              <Text variant="body" accessibilityRole="header">Scoring</Text>
              <ChipRow options={FORMATS} value={format} onChange={setFormat} />
              <Text variant="caption" muted>{FORMATS.find(f => f.id === format)?.hint}</Text>
            </View>
            <Field label="Entry fee per player ($)" testID="tournament-fee" value={fee} onChangeText={v => setFee(cleanFee(v))} keyboardType="decimal-pad" />
            {entryFee > 0 ? (
              <View style={{ gap: space.row }}>
                <Text variant="body" accessibilityRole="header">About how many players?</Text>
                <ChipRow options={FIELD_SIZES.map(n => ({ id: n, label: n === 24 ? '17+' : String(n) }))} value={field} onChange={setField} />
                <Text variant="caption" muted>Pays {payoutLines(0, payouts).map(p => p.share).join(' / ')} of the pot. Ties split the places they cover.</Text>
              </View>
            ) : null}
          </>
        ) : (
          <Field label="Tournament code" testID="tournament-code-input" value={code} onChangeText={v => setCode(cleanCode(v))}
            placeholder="6 letters" autoCapitalize="characters" autoCorrect={false} />
        )}
        <View style={{ gap: space.row }}>
          <Text variant="body">{mode === 'start' ? "Your group's round (optional)" : "Your group's round"}</Text>
          <RoundPicker rounds={rounds} selected={roundId} onSelect={id => setRoundId(prev => (mode === 'start' && prev === id ? null : id))} />
        </View>
      </ScrollView>
      <View style={{ paddingHorizontal: space.gutter, paddingTop: 12, paddingBottom: Math.max(insets.bottom, 16), gap: space.row, borderTopWidth: 1, borderTopColor: color.hairline }}>
        {error ? <Text accessibilityRole="alert" tone={color.loss}>{error}</Text> : null}
        {created ? (
          <Button label="Open the tournament" onPress={() => open(created)} />
        ) : (
          <Button label={mode === 'start' ? 'Create tournament' : 'Add my group'} loading={busy}
            disabled={mode === 'join' && (code.length !== 6 || !roundId)} onPress={mode === 'start' ? start : join} />
        )}
      </View>
    </KeyboardAvoidingView>
  );
}
