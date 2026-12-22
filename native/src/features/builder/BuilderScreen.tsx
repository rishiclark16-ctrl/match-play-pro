/**
 * AI Game Builder: describe the game (typed or spoken) -> parse-house-game -> confirm the
 * rules -> save as a personal format or a group's house game. Port of the web's
 * HouseGameBuilder + HouseGameConfirm (keep in step).
 */
import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, HeroCard, ScreenHeader, Text } from '../../ui';
import { color, font, radius, space, touch } from '../../theme/tokens';
import { useAuth } from '../../data';
import { supabase } from '../../supabase';
import { TourModal } from '../tutorial/TourModal';
import { AI_BUILDER_STEPS } from '../tutorial/copy';
import { useTour } from '../tutorial/useTour';
import { useSpeech } from '../../services/speech';
import { MicButton, appendTranscript } from '../voice';
import { usePaywall, useSubscription } from '../subscription';
import type { ParsedPrimitive } from '@/types/houseGame';
import { loadHouseGame, parseDescription, saveFormat, saveHouseGame } from './api';
import { useFormats } from './useFormats';
import { NameField, RuleEditor } from './RuleEditor';
import {
  EXAMPLES, MIN_DESCRIPTION, buildActive, builderGate, checkRules, defaultName, initialRules,
  ruleWarnings, selectedLabel, splitParsed, suggestName, wantsBuilderTour, type BuilderMode, type RuleState,
} from './model';

type Phase = { kind: 'describe' } | { kind: 'confirm'; parsed: ParsedPrimitive[] } | { kind: 'saved'; formatId: string | null };

export function BuilderScreen({ mode, prefill, returnTo }: { mode: BuilderMode; prefill?: string; returnTo?: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { userId } = useAuth();
  const sub = useSubscription();
  const paywall = usePaywall();
  const { formats, loading: formatsLoading } = useFormats();
  const [description, setDescription] = useState(prefill ?? '');
  const [phase, setPhase] = useState<Phase>({ kind: 'describe' });
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rules, setRules] = useState<RuleState>({ checked: [], values: {} });
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const speech = useSpeech();

  const gate = sub.loading || formatsLoading ? null : builderGate(mode, sub.isPro, formats.length);
  // Once ever, as on the web.
  const tour = useTour('ai_builder', userId, wantsBuilderTour({ loading: sub.loading || formatsLoading, gated: !!gate, describing: phase.kind === 'describe' }));
  useEffect(() => { if (gate) paywall.open(gate); }, [gate]); // eslint-disable-line react-hooks/exhaustive-deps

  const leave = () => (returnTo ? router.replace(returnTo as never) : router.canGoBack() ? router.back() : router.replace('/'));

  const onMic = async () => {
    if (speech.phase === 'recording') {
      const t = await speech.stop();
      if (t) setDescription(d => appendTranscript(d, t));
    } else if (speech.phase === 'idle') await speech.start();
  };

  const build = async () => {
    if (gate) { paywall.open(gate); return; }
    const d = description.trim();
    if (d.length < MIN_DESCRIPTION) { setError('Add more detail about your game'); return; }
    setError(null); setParsing(true);
    const parsed = await parseDescription(supabase, d);
    setParsing(false);
    if (!parsed) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setError("Couldn't read your game rules. Check your connection and try again.");
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setRules(initialRules(parsed));
    setName(suggestName(parsed, d, mode));
    setPhase({ kind: 'confirm', parsed });
  };

  const parsed = phase.kind === 'confirm' ? phase.parsed : [];
  const active = useMemo(() => buildActive(rules, parsed), [rules, parsed]);
  const warnings = useMemo(() => ruleWarnings(active), [active]);

  const save = async () => {
    if (!userId) return;
    const problem = checkRules(active);
    if (problem) { setError(problem); return; }
    setError(null); setSaving(true);
    const input = { name: name.trim() || defaultName(mode), description: description.trim(), activePrimitives: active };
    let ok = false; let formatId: string | null = null;
    if (mode.kind === 'personal') {
      formatId = await saveFormat(supabase, userId, input);
      ok = !!formatId;
    } else {
      const prev = await loadHouseGame(supabase, mode.groupId).catch(() => null);
      ok = await saveHouseGame(supabase, userId, mode.groupId, input, prev?.version ?? 0);
    }
    setSaving(false);
    if (!ok) { setError('Failed to save. Try again.'); return; }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setPhase({ kind: 'saved', formatId });
  };

  if (phase.kind === 'describe') {
    return (
      <KeyboardAvoidingView testID="builder-screen" behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: color.ground }}>
        <ScreenHeader title="AI Game Builder" subtitle={mode.kind === 'personal' ? 'My games' : 'House game'} back
          right={<View style={{ backgroundColor: color.lime, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 }}>
            <Text style={{ fontFamily: font.bold, fontSize: 12, color: color.forest }}>{sub.isPro ? 'PRO' : '1 FREE'}</Text></View>} />
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.gutter, gap: 14, paddingBottom: 40 }}>
          <HeroCard style={{ gap: 10 }}>
            <Text variant="caption" tone={color.onForestMuted}>Describe your game</Text>
            <Text variant="title" tone={color.onForest}>Tell us how your group plays.</Text>
            <Text tone={color.onForestMuted}>Bets, presses, junk, handicaps. Plain English is fine.</Text>
            <TextInput testID="builder-description" accessibilityLabel="Describe your game" value={description} onChangeText={setDescription}
              multiline placeholder='E.g. "Nassau with 2-down auto presses, birdies are worth a unit."' placeholderTextColor={color.mutedText}
              style={{ minHeight: 130, backgroundColor: color.surface, borderRadius: radius.card, padding: 14, fontFamily: font.regular, fontSize: 16, color: color.ink, textAlignVertical: 'top' }} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <MicButton testID="builder-mic" phase={speech.phase} label="Say it" wide onPress={() => void onMic()} />
              {description ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Clear" onPress={() => setDescription('')} style={{ minHeight: touch.min, justifyContent: 'center', paddingHorizontal: 8 }}>
                  <Text tone={color.onForestMuted}>Clear</Text>
                </Pressable>
              ) : null}
            </View>
            {speech.error ? <Text variant="caption" tone={color.lime}>{speech.error}</Text> : null}
          </HeroCard>
          {!description.trim() && (
            <View style={{ gap: 8 }}>
              <Text variant="label">Try one</Text>
              {EXAMPLES.map(e => (
                <Card key={e.label} testID={`builder-example-${e.label}`} onPress={() => setDescription(e.text)} accessibilityLabel={`Use the ${e.label} example`}>
                  <Text style={{ fontFamily: font.bold }}>{e.label}</Text>
                  <Text variant="caption" muted>{e.text}</Text>
                </Card>
              ))}
            </View>
          )}
          {error ? <Text testID="builder-error" tone={color.loss}>{error}</Text> : null}
        </ScrollView>
        <View style={{ padding: space.gutter, paddingBottom: Math.max(insets.bottom, 16) }}>
          <Button testID="builder-parse" label={parsing ? 'Reading your game…' : 'Read my rules'} loading={parsing}
            disabled={description.trim().length < MIN_DESCRIPTION || parsing} onPress={() => void build()} />
        </View>
        <TourModal visible={tour.visible} steps={AI_BUILDER_STEPS} lastLabel="Let's build it" onClose={tour.close} />
      </KeyboardAvoidingView>
    );
  }

  if (phase.kind === 'saved') {
    const personal = mode.kind === 'personal';
    return (
      <View testID="builder-saved" style={{ flex: 1, backgroundColor: color.ground, padding: space.gutter, paddingTop: insets.top + 40, gap: 14 }}>
        <HeroCard style={{ gap: 8 }}>
          <Text variant="caption" tone={color.onForestMuted}>{personal ? 'Format saved' : 'House game saved'}</Text>
          <Text variant="title" tone={color.onForest}>{name.trim() || defaultName(mode)}</Text>
          <Text tone={color.onForestMuted}>{active.length} rule{active.length === 1 ? '' : 's'}. {personal ? 'Pick it in the Games step when you set up a round.' : 'Everyone in the group can play it.'}</Text>
        </HeroCard>
        <Button testID="builder-start-round" label="Start a round with it" variant="forest"
          onPress={() => router.replace((personal && phase.formatId ? `/new-round?formatId=${phase.formatId}` : '/new-round') as never)} />
        <Button testID="builder-done" label={returnTo ? 'Back to setup' : 'Done'} variant="muted" onPress={leave} />
      </View>
    );
  }

  const sp = splitParsed(parsed);
  return (
    <View testID="builder-confirm" style={{ flex: 1, backgroundColor: color.ground }}>
      <ScreenHeader title="Confirm rules" subtitle={`${mode.kind === 'personal' ? 'My format' : 'House game'} · ${selectedLabel(rules.checked.length, sp.selectable)}`} back />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.gutter, gap: 12, paddingBottom: 40 }}>
        <Card style={{ gap: 6 }}>
          <Text testID="builder-found" style={{ fontFamily: font.bold }}>Found {sp.found.length + sp.custom.length} rule{sp.found.length + sp.custom.length === 1 ? '' : 's'} · {selectedLabel(rules.checked.length, sp.selectable)}</Text>
          <Text variant="caption" muted numberOfLines={3}>"{description.trim()}"</Text>
          <Pressable testID="builder-refine" accessibilityRole="button" onPress={() => setPhase({ kind: 'describe' })} style={{ minHeight: touch.min, justifyContent: 'center' }}>
            <Text tone={color.forest} style={{ fontFamily: font.semibold }}>Change the description</Text>
          </Pressable>
        </Card>
        {parsed.length === 0 && (
          <Card style={{ backgroundColor: '#FEF3C7' }}>
            <Text style={{ fontFamily: font.bold }}>We couldn't identify any rules from that description.</Text>
            <Text variant="caption">Try being more specific, or pick rules from the list below.</Text>
          </Card>
        )}
        <NameField label={mode.kind === 'personal' ? 'Format name' : 'Game name'} value={name} onChange={setName} placeholder={defaultName(mode)} />
        <RuleEditor rules={rules} setRules={setRules} parsed={parsed} warnings={warnings} />
        {error ? <Text testID="builder-error" tone={color.loss}>{error}</Text> : null}
      </ScrollView>
      <View style={{ padding: space.gutter, paddingBottom: Math.max(insets.bottom, 16) }}>
        <Button testID="builder-save" label={`${mode.kind === 'personal' ? 'Save format' : 'Save house game'} · ${rules.checked.length} rule${rules.checked.length === 1 ? '' : 's'}`}
          loading={saving} disabled={rules.checked.length === 0 || saving} onPress={() => void save()} />
      </View>
    </View>
  );
}
