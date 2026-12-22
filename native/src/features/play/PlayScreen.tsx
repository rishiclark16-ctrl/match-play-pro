/**
 * Say it and play (native): composer -> thinking -> review -> Tee off.
 * Mirrors src/pages/QuickRound.tsx + components/play/* on the web.
 */
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSpeech } from '../../services/speech';
import { MicButton, appendTranscript } from '../voice';
import { canTeeOff, type RoundDraft } from '@/lib/roundPlan/buildDraft';
import type { DraftFix } from '@/lib/roundPlan/types';
import { Button, Card, Chip, Sheet, Text } from '../../ui';
import { useAndroidBack } from '../../ui/useAndroidBack';
import { color, font, radius, space, touch } from '../../theme/tokens';
import { usePaywall } from '../subscription';
import { track } from '../../services/analytics';
import { useRoundBuilder } from './useRoundBuilder';
import { TeamPickSheet } from './TeamPickSheet';
import { EXAMPLES, STAKE_QUICK, courseNameFor, fixAction, gameLine } from './playModel';

export function PlayScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const b = useRoundBuilder();
  const paywall = usePaywall();
  // "Play it again" on the results screen passes the last round as /play?text=…
  const params = useLocalSearchParams<{ text?: string }>();
  const [text, setText] = useState(typeof params.text === 'string' ? params.text : '');
  const [courseOpen, setCourseOpen] = useState(false);
  const [stakeKey, setStakeKey] = useState<string | null>(null);
  const [teamKey, setTeamKey] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);

  const onFix = (f: DraftFix, code: string) => {
    const a = fixAction(f);
    setHint(null);
    track('ai_round_fix', { code, fix: f.open ?? 'apply' });
    if (a.kind === 'apply') void b.update(a.fix.apply!);
    else if (a.kind === 'course') setCourseOpen(true);
    else if (a.kind === 'stake') setStakeKey(a.key);
    else if (a.kind === 'paywall') paywall.open('Pro games');
    else if (a.kind === 'edit') b.reset();
    else if (a.kind === 'teams') setTeamKey(a.key);
    else if (a.kind === 'builder') router.push({ pathname: '/my-formats/new', params: { prefill: a.text } } as never);
    else setHint('That fix is coming to the app soon. Say it again a different way for now.');
  };

  const teeOff = async () => {
    const id = await b.teeOff();
    if (id) router.replace({ pathname: '/round/[id]', params: { id } });
  };

  const back = () => (b.phase === 'review' ? b.reset() : router.canGoBack() ? router.back() : router.replace('/'));

  // Android back leaves the review for the composer, and does nothing while teeing off.
  useAndroidBack(b.phase === 'review' || b.phase === 'creating', () => { if (b.phase === 'review') b.reset(); });

  return (
    <KeyboardAvoidingView testID="play-screen" behavior="padding" style={{ flex: 1, backgroundColor: color.ground }}>
      <View style={{ paddingTop: Math.max(insets.top, 20) + 4, paddingHorizontal: space.gutter, flexDirection: 'row', alignItems: 'center' }}>
        <Pressable testID="play-back" accessibilityRole="button" accessibilityLabel="Back" onPress={back} style={{ minWidth: touch.min, minHeight: touch.min, justifyContent: 'center' }}>
          <Text variant="label" tone={color.forest}>‹ Back</Text>
        </Pressable>
      </View>
      {b.phase === 'review' || b.phase === 'creating'
        ? b.draft && <Review draft={b.draft} creating={b.phase === 'creating'} failure={b.failure} hint={hint} onFix={onFix} onTeeOff={teeOff} onCourse={() => setCourseOpen(true)} onStake={setStakeKey} onAgain={b.reset} bottom={insets.bottom} />
        : <Composer text={text} setText={setText} thinking={b.phase === 'thinking'} ready={b.ready} failure={b.failure} onSubmit={() => b.run(text)} bottom={insets.bottom} />}
      {b.draft ? (
        <Sheet visible={courseOpen} onClose={() => setCourseOpen(false)} title="Pick the course">
          {b.draft.courseChoices.length ? b.draft.courseChoices.map(c => (
            <Card key={c.id} onPress={() => { setCourseOpen(false); void b.update({ course: c }); }} accessibilityLabel={`Play ${c.club_name}${c.location?.city ? `, ${c.location.city}` : ''}`}>
              <Text variant="body">{c.club_name}</Text>
              {c.location?.city ? <Text variant="caption" muted>{[c.location.city, c.location.state].filter(Boolean).join(', ')}</Text> : null}
            </Card>
          )) : <Text muted>No courses matched. Say the round again with the course name.</Text>}
          {b.draft.teeChoices.length > 1 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {b.draft.teeChoices.map(t => <Chip key={t.tee_name} label={t.tee_name} active={b.draft?.tee?.tee_name === t.tee_name} onPress={() => { setCourseOpen(false); void b.update({ teeName: t.tee_name }); }} />)}
            </View>
          ) : null}
        </Sheet>
      ) : null}
      <TeamPickSheet gameKey={teamKey} players={(b.draft?.players ?? []).map(p => ({ key: p.key, name: p.name }))} onClose={() => setTeamKey(null)}
        onPick={(key, teams) => { setTeamKey(null); void b.update({ teamsFor: { [key]: teams } }); }} />
      <StakeSheet gameKey={stakeKey} onClose={() => setStakeKey(null)} onPick={(key, amount) => { setStakeKey(null); void b.update({ stakeFor: { [key]: amount } }); }} />
    </KeyboardAvoidingView>
  );
}

function PlayMic({ text, setText, disabled }: { text: string; setText: (s: string) => void; disabled: boolean }) {
  const speech = useSpeech();
  const onPress = async () => {
    if (disabled) return;
    if (speech.phase === 'recording') {
      const t = await speech.stop();
      if (t) setText(appendTranscript(text, t));
    } else if (speech.phase === 'idle') await speech.start();
  };
  return (
    <View style={{ alignItems: 'flex-end', gap: 4 }}>
      <MicButton testID="play-mic" phase={speech.phase} label="Speak" onPress={() => void onPress()} />
      {speech.error ? <Text variant="caption" accessibilityRole="alert" tone={color.loss}>{speech.error}</Text> : null}
    </View>
  );
}

function Composer({ text, setText, thinking, ready, failure, onSubmit, bottom }: {
  text: string; setText: (s: string) => void; thinking: boolean; ready: boolean; failure: string | null; onSubmit: () => void; bottom: number;
}) {
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.gutter, gap: space.section, paddingBottom: Math.max(bottom, 16) + 16 }}>
      <Text variant="title" accessibilityRole="header">Say the round</Text>
      <Text muted>The course, who's playing and the bet, in one sentence.</Text>
      <View style={{ backgroundColor: color.surface, borderRadius: radius.card, borderWidth: 1, borderColor: color.hairline, padding: 14 }}>
        <TextInput testID="play-input" accessibilityLabel="Describe the round" value={text} onChangeText={setText} multiline editable={!thinking}
          placeholder="Sonoma with Jack and Mike, $5 Nassau" placeholderTextColor={color.mutedText}
          style={{ minHeight: 96, fontFamily: font.medium, fontSize: 18, color: color.ink, textAlignVertical: 'top' }} />
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
          <PlayMic text={text} setText={setText} disabled={thinking} />
        </View>
      </View>
      {failure ? <Text accessibilityRole="alert" tone={color.loss}>{failure}</Text> : null}
      {thinking ? (
        <View testID="play-thinking" accessibilityLiveRegion="polite" style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <ActivityIndicator color={color.forest} /><Text muted>Setting it up…</Text>
        </View>
      ) : <Button testID="play-submit" label="Set it up" onPress={onSubmit} disabled={!ready || text.trim().length < 3} />}
      {!text && !thinking ? (
        <View style={{ gap: space.row }}>
          <Text variant="label" accessibilityRole="header">Try saying</Text>
          {EXAMPLES.map(e => (
            <Card key={e} onPress={() => setText(e)} accessibilityLabel={`Use example: ${e}`}><Text>{e}</Text></Card>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

function Review({ draft: d, creating, failure, hint, onFix, onTeeOff, onCourse, onStake, onAgain, bottom }: {
  draft: RoundDraft; creating: boolean; failure: string | null; hint: string | null; onFix: (f: DraftFix, code: string) => void; onTeeOff: () => void;
  onCourse: () => void; onStake: (key: string) => void; onAgain: () => void; bottom: number;
}) {
  if (d.notARound) {
    return (
      <View testID="play-not-a-round" style={{ padding: space.gutter, gap: space.section }}>
        <Text variant="title" accessibilityRole="header">That doesn't sound like a round</Text>
        <Text muted>Say the course, who's playing and the game. For example: "{EXAMPLES[0]}".</Text>
        <Button label="Say it again" onPress={onAgain} />
      </View>
    );
  }
  const ready = canTeeOff(d);
  return (
    <View style={{ flex: 1 }}>
      <ScrollView testID="play-review" contentContainerStyle={{ padding: space.gutter, gap: space.section, paddingBottom: 140 }}>
        <Text variant="caption" muted>"{d.text}"{d.source === 'local' ? ' · set up without AI' : ''}</Text>
        {d.issues.map((i, n) => (
          <View key={i.key ?? `${i.field}-${n}`} testID="play-issue" style={{ backgroundColor: '#FDECEA', borderRadius: radius.card, padding: 14, gap: 8 }}>
            <Text tone={color.loss}>{i.message}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {(i.fixes ?? []).map(f => <Chip key={f.label} label={f.label} onPress={() => onFix(f, i.code ?? 'other')} />)}
            </View>
          </View>
        ))}
        {hint ? <Text muted>{hint}</Text> : null}
        <Text variant="label" accessibilityRole="header">Course</Text>
        <Card testID="play-course" onPress={onCourse} accessibilityLabel={`Change course, ${d.course ? courseNameFor(d) : d.courseQuery ? `no match for ${d.courseQuery}` : 'none picked'}`}>
          <Text variant="body">{d.course ? courseNameFor(d) : d.courseQuery ? `No match for "${d.courseQuery}"` : 'Pick a course'}</Text>
          <Text variant="caption" muted>{d.holes} holes{d.slope ? ` · slope ${d.slope}` : ''}</Text>
        </Card>
        <Text variant="label" accessibilityRole="header">Players</Text>
        <Card testID="play-players">
          {d.players.map(p => (
            <Text key={p.key} variant="body">{p.name}{p.kind === 'guest' ? ' (guest)' : ''}{p.handicap != null ? ` · ${p.handicap}` : ''}</Text>
          ))}
        </Card>
        <Text variant="label" accessibilityRole="header">Games</Text>
        {d.games.length ? d.games.map(g => {
          const key = d.gameKeys[g.id];
          return (
            <Card key={g.id} testID="play-game" onPress={key ? () => onStake(key) : undefined} accessibilityLabel={key ? `${gameLine(g)}, change amount` : gameLine(g)}>
              <Text variant="body">{gameLine(g)}</Text>
            </Card>
          );
        }) : <Text muted>No games: just keeping score.</Text>}
        {d.assumptions.map((a, n) => <Text key={n} variant="caption" muted>• {a.message}</Text>)}
        {d.notes.length ? (
          <View testID="play-not-set-up" style={{ gap: space.row }}>
            <Text variant="label" accessibilityRole="header">Not set up</Text>
            {d.notes.map((note, n) => (
              <Card key={`${note.said}-${n}`}>
                <Text variant="body">{note.said}</Text>
                <Text variant="caption" muted>{note.message}</Text>
                {note.fixes.length ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
                    {note.fixes.map(f => <Chip key={f.label} label={f.label} onPress={() => onFix(f, note.why)} />)}
                  </View>
                ) : null}
              </Card>
            ))}
          </View>
        ) : null}
      </ScrollView>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: space.gutter, paddingBottom: Math.max(bottom, 16) + 8, backgroundColor: color.ground, borderTopWidth: 1, borderTopColor: color.hairline, gap: 6 }}>
        {failure ? <Text accessibilityRole="alert" tone={color.loss}>{failure}</Text> : null}
        <Button testID="play-tee-off" label={ready ? 'Tee off' : 'Fix the red items first'} onPress={onTeeOff} disabled={!ready || creating} loading={creating} />
      </View>
    </View>
  );
}

function StakeSheet({ gameKey, onClose, onPick }: { gameKey: string | null; onClose: () => void; onPick: (key: string, amount: number) => void }) {
  const [typed, setTyped] = useState('');
  const amount = Number(typed.replace(/[^0-9.]/g, ''));
  return (
    <Sheet visible={!!gameKey} onClose={onClose} title="How much?">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {STAKE_QUICK.map(n => <Chip key={n} label={`$${n}`} onPress={() => gameKey && onPick(gameKey, n)} />)}
        <Chip label="No money" onPress={() => gameKey && onPick(gameKey, 0)} />
      </View>
      <TextInput accessibilityLabel="Amount in dollars" value={typed} onChangeText={setTyped} keyboardType="decimal-pad" placeholder="Other amount"
        placeholderTextColor={color.mutedText} style={{ minHeight: touch.min, borderWidth: 1, borderColor: color.hairline, borderRadius: radius.button, paddingHorizontal: 12, fontFamily: font.medium, fontSize: 17, color: color.ink, backgroundColor: color.surface }} />
      <Button label="Set amount" variant="forest" disabled={!(amount > 0)} onPress={() => gameKey && onPick(gameKey, amount)} />
    </Sheet>
  );
}
