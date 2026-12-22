/** Join a round by code, then pick your seat ("Which one are you?") or just watch. */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../../data';
import { Button, LoadingState, ScreenHeader, Text } from '../../ui';
import { useAndroidBack } from '../../ui/useAndroidBack';
import { color, font, radius, space, touch } from '../../theme/tokens';
import { claimSeat, lookupRound, openSeats, watchAsSpectator, type Seat } from './joinData';
import { CODE_LENGTH, cleanCode, isValidCode } from './model';
import { savePendingJoin } from './pendingJoin';
import { ScanButton } from '../qr/ScanButton';

export function JoinScreen({ initialCode }: { initialCode?: string }) {
  const router = useRouter();
  const { status, userId } = useAuth();
  const fromLink = cleanCode(initialCode ?? '');
  const [code, setCode] = useState(fromLink);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seats, setSeats] = useState<Seat[] | null>(null);
  const [claiming, setClaiming] = useState<string | null>(null);
  const started = useRef(false);

  /** Open the round, keeping Home underneath (the scorecard has no back button). */
  const openRound = (id: string) => {
    if (!router.canGoBack()) { router.replace('/'); router.push({ pathname: '/round/[id]', params: { id } }); }
    else router.replace({ pathname: '/round/[id]', params: { id } });
  };

  const watch = async (roundId: string) => {
    if (!userId) return;
    await watchAsSpectator(roundId, userId);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    openRound(roundId);
  };

  const submit = async (value = code) => {
    if (!isValidCode(value) || busy) { if (value.length === CODE_LENGTH) setError('Invalid join code'); return; }
    setBusy(true); setError(null);
    const found = await lookupRound(value);
    if (!found.ok) { setError(found.error); setBusy(false); return; }
    const open = await openSeats(value);
    if (open.length) setSeats(open);
    else await watch(found.roundId);
    setBusy(false);
  };

  // Signed out: keep the code and go sign in. From a link: continue on its own, once.
  useEffect(() => {
    if (status === 'signed_out') {
      if (fromLink) savePendingJoin(fromLink);
      router.replace('/sign-in');
    } else if (status === 'signed_in' && !started.current && isValidCode(fromLink)) {
      started.current = true;
      submit(fromLink);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per auth change
  }, [status]);

  // A link or scan while this screen is already open changes the code.
  useEffect(() => {
    if (status !== 'signed_in' || !started.current || !isValidCode(fromLink) || fromLink === code) return;
    setSeats(null); setCode(fromLink); submit(fromLink);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new link
  }, [fromLink]);

  const claim = async (seat: Seat) => {
    setClaiming(seat.player_id); setError(null);
    const roundId = await claimSeat(code, seat);
    if (!roundId) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setError('Someone already took that spot. Pick again.');
      const open = await openSeats(code);
      setSeats(open.length ? open : null);
      setClaiming(null);
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    openRound(roundId);
  };

  // Android back leaves the seat picker for the code entry.
  useAndroidBack(!!seats, () => { setSeats(null); setError(null); });

  if (status !== 'signed_in') return <LoadingState />;

  return (
    <KeyboardAvoidingView testID="join-screen" behavior="padding" style={{ flex: 1, backgroundColor: color.ground }}>
      <ScreenHeader title="Join a round" back />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: 32, gap: space.section }}>
        {seats ? (
          <View testID="seat-picker" style={{ gap: space.row }}>
            <Text variant="title" accessibilityRole="header">Which one are you?</Text>
            <Text variant="body" muted style={{ fontFamily: font.regular }}>Pick your name to follow your score and the bets.</Text>
            {seats.map((s, i) => (
              <Pressable key={s.player_id} testID={`seat-option-${i}`} accessibilityRole="button" accessibilityLabel={`I'm ${s.name}`}
                disabled={!!claiming} onPress={() => claim(s)} style={({ pressed }) => [styles.seat, (pressed || claiming) && { opacity: 0.6 }]}>
                <View style={styles.initial}><Text variant="body" allowFontScaling={false} tone={color.forest}>{s.name.trim().charAt(0).toUpperCase()}</Text></View>
                <Text variant="body" numberOfLines={1} style={{ flex: 1, fontSize: 17 }}>{s.name}</Text>
                {claiming === s.player_id ? <ActivityIndicator accessibilityLabel="Claiming your spot" color={color.forest} /> : null}
              </Pressable>
            ))}
            {error ? <Text accessibilityRole="alert" tone={color.loss}>{error}</Text> : null}
            <View testID="seat-watch">
              <Button label="I'm not playing, just watch" variant="muted" disabled={!!claiming} onPress={() => watch(seats[0].round_id)} />
            </View>
          </View>
        ) : (
          <>
            <Text variant="body" muted style={{ fontFamily: font.regular }}>Enter the round code to take your spot or watch live.</Text>
            <TextInput testID="join-code-input" accessibilityLabel="Round code" value={code} placeholder="XXXXXX" placeholderTextColor={color.mutedText}
              autoCapitalize="characters" autoCorrect={false} maxLength={CODE_LENGTH} returnKeyType="go" onSubmitEditing={() => submit()}
              onChangeText={v => { setCode(cleanCode(v)); setError(null); }} style={styles.code} maxFontSizeMultiplier={1.4} />
            {error ? <Text accessibilityRole="alert" tone={color.loss} style={{ textAlign: 'center' }}>{error}</Text> : null}
            <View testID="join-continue">
              <Button label="Continue" loading={busy} disabled={code.length !== CODE_LENGTH} onPress={() => submit()} />
            </View>
            <ScanButton testID="join-scan-qr" onJoinCode={c => { setCode(c); setError(null); submit(c); }} />
            <Text variant="caption" muted style={{ textAlign: 'center' }}>You'll see scores update live as the scorekeeper enters them.</Text>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  code: {
    minHeight: 64, borderRadius: radius.card, borderWidth: 1, borderColor: color.hairline, backgroundColor: color.surface,
    textAlign: 'center', fontSize: 26, letterSpacing: 6, fontFamily: font.bold, color: color.ink,
  },
  seat: {
    minHeight: touch.min + 16, borderRadius: radius.card, borderWidth: 1, borderColor: color.hairline, backgroundColor: color.surface,
    paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12,
  },
  initial: { width: 40, height: 40, borderRadius: 999, backgroundColor: color.lime, alignItems: 'center', justifyContent: 'center' },
});
