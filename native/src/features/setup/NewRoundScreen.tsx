/**
 * Manual round setup: course -> players -> games -> Start round.
 * Mirrors src/pages/NewRound.tsx (CourseStep, PlayersStep, FormatStep) on the web.
 */
import { useCallback, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { PersonalGameFormat } from '@/types/houseGame';
import { SavedFormatPicker } from '../builder/SavedFormatPicker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { generateId } from '@/types/golf';
import { Button, Card, Chip, Text } from '../../ui';
import { useAndroidBack } from '../../ui/useAndroidBack';
import { color, font, radius, space, touch } from '../../theme/tokens';
import { usePaywall, useSubscription } from '../subscription';
import { useNewRound } from './useNewRound';
import { BestBallTeams, GameOptions, NineChoice, PlayerHandicaps } from './SetupExtrasUI';
import { GAME_INFO, SETUP_GAMES, canAddPlayer, courseLabel, nassauNote, playerGate, proBlock, setupProblem, type SetupGame } from './setupModel';

type Step = 'course' | 'players' | 'games';
const STEPS: Step[] = ['course', 'players', 'games'];
const TITLES: Record<Step, string> = { course: 'Where are you playing?', players: "Who's playing?", games: 'Pick the games' };

const inputStyle = {
  minHeight: touch.min, borderRadius: radius.button, borderWidth: 1, borderColor: color.hairline, backgroundColor: color.surface,
  paddingHorizontal: 14, fontFamily: font.medium, fontSize: 16, color: color.ink,
} as const;

export function NewRoundScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const r = useNewRound();
  const { limits } = useSubscription();
  const paywall = usePaywall();
  const [step, setStep] = useState<Step>('course');
  const [query, setQuery] = useState('');
  const [guest, setGuest] = useState('');
  const s = r.state;
  const { formatId } = useLocalSearchParams<{ formatId?: string }>();
  const update = r.update;
  const pickFormat = useCallback((f: PersonalGameFormat | null) => update(x => ({ ...x, format: f })), [update]);

  const back = () => {
    const i = STEPS.indexOf(step);
    if (i > 0) setStep(STEPS[i - 1]);
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  // Android back steps back through the wizard; while the round is being created it does nothing.
  useAndroidBack(step !== STEPS[0] || r.creating, () => { if (!r.creating) back(); });

  const addPlayer = (p: { name: string; handicap: number | null; profileId?: string }) => {
    if (!s) return;
    if (!canAddPlayer(s.players.length, limits)) { paywall.open('More than 4 players'); return; }
    r.update(x => ({ ...x, players: [...x.players, { key: generateId(), ...p }] }));
  };

  const toggleGame = (g: SetupGame) => {
    if (!s) return;
    const pro = proBlock(g, limits);
    if (pro && !s.games[g].on) { paywall.open(pro); return; }
    r.update(x => ({ ...x, games: { ...x.games, [g]: { ...x.games[g], on: !x.games[g].on } } }));
  };

  const start = async () => {
    const id = await r.start();
    if (id) router.replace({ pathname: '/round/[id]', params: { id } });
  };

  const next = () => {
    if (!s) return;
    if (step === 'course' && !s.course) { r.setError('Pick a course'); return; }
    r.setError(null);
    setStep(STEPS[STEPS.indexOf(step) + 1]);
  };

  return (
    <KeyboardAvoidingView testID="setup-screen" behavior="padding" style={{ flex: 1, backgroundColor: color.ground }}>
      <View style={{ paddingTop: Math.max(insets.top, 20) + 4, paddingHorizontal: space.gutter, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable testID="setup-back" accessibilityRole="button" accessibilityLabel="Back" onPress={back} style={{ minWidth: touch.min, minHeight: touch.min, justifyContent: 'center' }}>
          <Text variant="label" tone={color.forest}>‹ Back</Text>
        </Pressable>
        <Text variant="caption" muted accessibilityRole="text">Step {STEPS.indexOf(step) + 1} of {STEPS.length}</Text>
      </View>
      {!s ? <ActivityIndicator accessibilityLabel="Loading" color={color.forest} style={{ marginTop: 40 }} /> : (
        <>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.gutter, gap: space.section, paddingBottom: 140 }}>
            <Text variant="title" accessibilityRole="header">{TITLES[step]}</Text>

            {step === 'course' ? (
              <>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput testID="setup-course-input" accessibilityLabel="Search courses" value={query} onChangeText={setQuery} placeholder="Course name"
                    placeholderTextColor={color.mutedText} returnKeyType="search" onSubmitEditing={() => r.search(query)} autoCorrect={false} style={[inputStyle, { flex: 1 }]} />
                  <Button testID="setup-course-search" label="Search" variant="forest" onPress={() => r.search(query)} disabled={query.trim().length < 3} />
                </View>
                {r.searching ? <ActivityIndicator accessibilityLabel="Searching courses" color={color.forest} /> : null}
                {r.results.map((c, i) => (
                  <Card key={c.id} testID={`setup-course-${i}`} onPress={() => void r.pickCourse(c)} accessibilityLabel={`Play ${c.club_name}${c.location?.city ? `, ${c.location.city}` : ''}${s.course?.id === c.id ? ', selected' : ''}`}
                    style={s.course?.id === c.id ? { borderColor: color.forest, borderWidth: 2 } : undefined}>
                    <Text>{c.club_name}</Text>
                    {c.location?.city ? <Text variant="caption" muted>{[c.location.city, c.location.state].filter(Boolean).join(', ')}</Text> : null}
                  </Card>
                ))}
                {s.course ? (
                  <View style={{ gap: space.row }}>
                    <Text variant="label">Tees</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {(s.course.tees?.male?.length ? s.course.tees.male : s.course.tees?.female ?? []).map((t, i) => (
                        <View key={t.tee_name} testID={`setup-tee-${i}`}>
                          <Chip label={t.total_yards ? `${t.tee_name} · ${t.total_yards} yds` : t.tee_name} active={s.tee?.tee_name === t.tee_name} onPress={() => r.update(x => ({ ...x, tee: t }))} />
                        </View>
                      ))}
                    </View>
                    <Text variant="label">Holes</Text>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      {([18, 9] as const).map(h => <Chip key={h} label={`${h} holes`} active={s.holes === h} onPress={() => r.update(x => ({ ...x, holes: h }))} />)}
                    </View>
                    <NineChoice s={s} x={r.extras} set={r.setExtras} />
                    <Text testID="setup-course-picked" variant="caption" muted>{courseLabel(s)}</Text>
                  </View>
                ) : null}
              </>
            ) : null}

            {step === 'players' ? (
              <>
                {s.players.map((p, i) => (
                  <Card key={p.key} testID={`setup-player-${i}`}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <View style={{ flex: 1 }}>
                        <Text>{p.name}{i === 0 ? ' (you)' : p.profileId ? '' : ' · guest'}</Text>
                      </View>
                      <TextInput accessibilityLabel={`${p.name} handicap`} keyboardType="decimal-pad" placeholder="HCP" placeholderTextColor={color.mutedText}
                        value={p.handicap == null ? '' : String(p.handicap)}
                        onChangeText={v => { const n = v.trim() === '' ? null : Number(v); if (n === null || Number.isFinite(n)) r.update(x => ({ ...x, players: x.players.map(q => (q.key === p.key ? { ...q, handicap: n } : q)) })); }}
                        style={[inputStyle, { minWidth: 72, textAlign: 'center' }]} />
                      {i > 0 ? (
                        <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${p.name}`} onPress={() => r.update(x => ({ ...x, players: x.players.filter(q => q.key !== p.key), teamA: x.teamA.filter(k => k !== p.key) }))}
                          style={{ minWidth: touch.min, minHeight: touch.min, alignItems: 'center', justifyContent: 'center' }}>
                          <Text muted allowFontScaling={false}>✕</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </Card>
                ))}
                {s.players.length > 1 || s.course ? <PlayerHandicaps s={s} x={r.extras} set={r.setExtras} /> : null}
                <Text variant="label">Add a guest</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput testID="setup-guest-input" accessibilityLabel="Guest name" value={guest} onChangeText={setGuest} placeholder="Name" placeholderTextColor={color.mutedText}
                    returnKeyType="done" style={[inputStyle, { flex: 1 }]} />
                  <Button testID="setup-guest-add" label="Add" variant="forest" disabled={!guest.trim()} onPress={() => { addPlayer({ name: guest.trim(), handicap: null }); setGuest(''); }} />
                </View>
                {r.friends.filter(f => !s.players.some(p => p.profileId === f.profileId)).length ? <Text variant="label">Friends</Text> : null}
                {r.friends.filter(f => !s.players.some(p => p.profileId === f.profileId)).map(f => (
                  <Card key={f.profileId} testID={`setup-friend-${f.profileId}`} onPress={() => addPlayer(f)} accessibilityLabel={`Add ${f.name}${f.handicap != null ? `, handicap ${f.handicap}` : ''}`}>
                    <Text>+ {f.name}</Text>
                    {f.handicap != null ? <Text variant="caption" muted>Handicap {f.handicap}</Text> : null}
                  </Card>
                ))}
              </>
            ) : null}

            {step === 'games' ? (
              <>
                <Games r={r} onToggle={toggleGame} limits={limits} openPaywall={paywall.open} />
                <BestBallTeams s={s} x={r.extras} set={r.setExtras} />
                <GameOptions s={s} x={r.extras} set={r.setExtras} />
                <SavedFormatPicker selectedId={s.format?.id ?? null} initialId={formatId} onSelect={pickFormat} />
              </>
            ) : null}

            {r.error ? <Text testID="setup-error" accessibilityRole="alert" tone={color.loss}>{r.error}</Text> : null}
          </ScrollView>
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: space.gutter, paddingBottom: Math.max(insets.bottom, 16) + 8, backgroundColor: color.ground }}>
            {step === 'games'
              ? <Button testID="setup-start" label="Start round" onPress={start} loading={r.creating} disabled={!!setupProblem(s) || r.creating} />
              : <Button testID="setup-next" label="Next" onPress={next} />}
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
}

function Games({ r, onToggle, limits, openPaywall }: {
  r: ReturnType<typeof useNewRound>; onToggle: (g: SetupGame) => void; limits: Parameters<typeof proBlock>[1]; openPaywall: (f?: string) => void;
}) {
  const s = r.state!;
  const n = s.players.length;
  const setStake = (g: SetupGame, v: string) => r.update(x => ({ ...x, games: { ...x.games, [g]: { ...x.games[g], stakes: v.replace(/[^0-9.]/g, '') } } }));
  const setFlag = (g: SetupGame, k: 'carryover' | 'autoPress' | 'modified', v: boolean) => r.update(x => ({ ...x, games: { ...x.games, [g]: { ...x.games[g], [k]: v } } }));
  const fourballGate = playerGate('fourball', n);
  return (
    <View style={{ gap: space.section }}>
      <Card testID="setup-game-match">
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: s.matchPlay }} accessibilityLabel="Match play" accessibilityHint="Win holes, paid on the match" onPress={() => r.update(x => ({ ...x, matchPlay: !x.matchPlay }))}
          style={{ minHeight: touch.min, justifyContent: 'center' }}>
          <Text>{s.matchPlay ? '✓ ' : ''}Match play</Text>
          <Text variant="caption" muted>Win holes, paid on the match</Text>
        </Pressable>
        {s.matchPlay ? (
          <View style={{ gap: space.row, marginTop: 8 }}>
            <StakeInput value={s.matchStakes} onChange={v => r.update(x => ({ ...x, matchStakes: v.replace(/[^0-9.]/g, '') }))} label="Match stake" />
            {!fourballGate ? (
              <>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Chip label="Singles" active={s.matchFormat === 'singles'} onPress={() => r.update(x => ({ ...x, matchFormat: 'singles' }))} />
                  <Chip label="Team match (2 v 2)" active={s.matchFormat === 'fourball'} onPress={() => r.update(x => ({ ...x, matchFormat: 'fourball' }))} />
                </View>
                {s.matchFormat === 'fourball' ? (
                  <>
                    <Text variant="caption" muted>Tap two partners for team A</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {s.players.map(p => (
                        <Chip key={p.key} label={p.name} active={s.teamA.includes(p.key)}
                          onPress={() => r.update(x => ({ ...x, teamA: x.teamA.includes(p.key) ? x.teamA.filter(k => k !== p.key) : x.teamA.length < 2 ? [...x.teamA, p.key] : x.teamA }))} />
                      ))}
                    </View>
                    <Text variant="label">Team score on each hole</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {([['best', 'Best ball'], ['aggregate', 'Low total'], ['best_and_aggregate', 'Both']] as const).map(([k, l]) => (
                        <Chip key={k} label={l} active={s.teamScoring === k} onPress={() => r.update(x => ({ ...x, teamScoring: k }))} />
                      ))}
                    </View>
                    <Text variant="label">Money</Text>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      {([['match', 'On the match'], ['per_hole', 'Per hole up']] as const).map(([k, l]) => (
                        <Chip key={k} label={l} active={s.matchPayout === k} onPress={() => r.update(x => ({ ...x, matchPayout: k }))} />
                      ))}
                    </View>
                  </>
                ) : null}
              </>
            ) : null}
          </View>
        ) : null}
      </Card>
      {SETUP_GAMES.map(g => {
        const info = GAME_INFO[g];
        const gate = playerGate(g, n);
        const pro = proBlock(g, limits);
        const t = s.games[g];
        const on = t.on && !gate;
        return (
          <Card key={g} testID={`setup-game-${g}`} style={gate ? { opacity: 0.5 } : undefined}>
            <Pressable accessibilityRole="switch" accessibilityState={{ checked: on, disabled: !!gate }} accessibilityLabel={pro ? `${info.label}, Pro` : info.label} accessibilityHint={gate ?? info.rule} disabled={!!gate} onPress={() => onToggle(g)}
              style={{ minHeight: touch.min, justifyContent: 'center' }}>
              <Text>{on ? '✓ ' : ''}{info.label}{pro ? ' · Pro' : ''}</Text>
              <Text variant="caption" muted>{gate ?? info.rule}</Text>
            </Pressable>
            {on ? (
              <View style={{ gap: space.row, marginTop: 8 }}>
                {g !== 'stableford' && g !== 'bestball' ? <StakeInput value={t.stakes} onChange={v => setStake(g, v)} label={`${info.label} stake`} /> : null}
                {g === 'skins' ? <Chip label="Carry over ties" active={!!t.carryover} onPress={() => (limits.skinsCarryover ? setFlag(g, 'carryover', !t.carryover) : openPaywall('Skins carryover'))} /> : null}
                {g === 'nassau' && n === 2 ? <Chip label="Auto-press 2 down" active={!!t.autoPress} onPress={() => setFlag(g, 'autoPress', !t.autoPress)} /> : null}
                {g === 'nassau' && nassauNote(n) ? <Text variant="caption" muted>{nassauNote(n)}</Text> : null}
                {g === 'stableford' ? <Chip label="Modified Stableford" active={!!t.modified} onPress={() => setFlag(g, 'modified', !t.modified)} /> : null}
                {(g === 'wolf' || g === 'vegas') ? <Chip label="Ties carry over" active={!!t.carryover} onPress={() => setFlag(g, 'carryover', !t.carryover)} /> : null}
              </View>
            ) : null}
          </Card>
        );
      })}
    </View>
  );
}

function StakeInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Text accessibilityElementsHidden importantForAccessibility="no">$</Text>
      <TextInput accessibilityLabel={label} keyboardType="decimal-pad" value={value} onChangeText={onChange} style={[inputStyle, { width: 96 }]} />
    </View>
  );
}
