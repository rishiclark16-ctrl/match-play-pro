/** Edit a saved format or a group's house game: name, rules on/off and values, delete (formats). Port of web HouseGameEdit. */
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, LoadingState, ScreenHeader, Text } from '../../ui';
import { color, font, space, touch } from '../../theme/tokens';
import { useAuth } from '../../data';
import { supabase } from '../../supabase';
import { usePaywall, useSubscription } from '../subscription';
import type { ActivePrimitive } from '@/types/houseGame';
import { deleteFormat, loadFormats, loadHouseGame, saveFormat, saveHouseGame } from './api';
import { NameField, RuleEditor } from './RuleEditor';
import { PublicToggle } from './PublicToggle';
import { buildActive, checkRules, defaultName, ruleWarnings, rulesFromActive, type BuilderMode, type RuleState } from './model';

interface Source { id: string; name: string; description: string; activePrimitives: ActivePrimitive[]; version: number; isPublic?: boolean }

export function EditScreen({ mode, formatId }: { mode: BuilderMode; formatId?: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { userId } = useAuth();
  const sub = useSubscription();
  const paywall = usePaywall();
  const [source, setSource] = useState<Source | null | undefined>(undefined);
  const [rules, setRules] = useState<RuleState>({ checked: [], values: {} });
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    (async () => {
      try {
        const s: Source | null = mode.kind === 'personal'
          ? (await loadFormats(supabase, userId)).find(f => f.id === formatId) ?? null
          : await loadHouseGame(supabase, mode.groupId);
        setSource(s);
        if (s) { setRules(rulesFromActive(s.activePrimitives)); setName(s.name || defaultName(mode)); }
      } catch { setSource(null); setError("Couldn't load it. Check your signal."); }
    })();
  }, [userId, formatId, mode.kind === 'group' ? mode.groupId : '']); // eslint-disable-line react-hooks/exhaustive-deps

  const active = useMemo(() => buildActive(rules, [], source?.activePrimitives ?? []), [rules, source]);
  const warnings = useMemo(() => ruleWarnings(active), [active]);
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const save = async () => {
    if (!userId || !source) return;
    if (mode.kind === 'group' && !sub.isPro) { paywall.open('House Game'); return; }
    const problem = checkRules(active);
    if (problem) { setError(problem); return; }
    setSaving(true); setError(null);
    const input = { name: name.trim() || defaultName(mode), description: source.description, activePrimitives: active };
    const ok = mode.kind === 'personal'
      ? !!(await saveFormat(supabase, userId, { ...input, id: source.id, version: source.version }))
      : await saveHouseGame(supabase, userId, mode.groupId, input, source.version);
    setSaving(false);
    if (ok) leave(); else setError('Failed to save. Try again.');
  };

  const remove = () => Alert.alert('Delete this format?', 'Rounds already played keep their rules.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => {
      if (userId && source && await deleteFormat(supabase, userId, source.id)) leave(); else setError("Couldn't delete it. Try again.");
    } },
  ]);

  if (source === undefined) return <LoadingState />;
  return (
    <View testID="builder-edit" style={{ flex: 1, backgroundColor: color.ground }}>
      <ScreenHeader title={mode.kind === 'personal' ? 'Edit format' : 'Edit house game'} subtitle={`${rules.checked.length} rule${rules.checked.length === 1 ? '' : 's'} on`} back />
      {!source ? (
        <View style={{ padding: space.gutter, gap: 12 }}>
          <Text>{error ?? 'Not found.'}</Text>
          {mode.kind === 'group' && (
            <Button testID="builder-edit-build" label="Build a house game" variant="forest"
              onPress={() => router.replace(`/groups/${mode.groupId}/house-game/new` as never)} />
          )}
        </View>
      ) : (
        <>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.gutter, gap: 12, paddingBottom: 40 }}>
            {source.description ? <Card><Text variant="caption" muted>"{source.description}"</Text></Card> : null}
            <NameField label={mode.kind === 'personal' ? 'Format name' : 'Game name'} value={name} onChange={setName} placeholder={defaultName(mode)} />
            {mode.kind === 'personal' && userId ? (
              <Card>
                <PublicToggle testID="builder-public" userId={userId} formatId={source.id} name={name || source.name} isPublic={!!source.isPublic}
                  onChange={v => setSource(x => (x ? { ...x, isPublic: v } : x))} />
              </Card>
            ) : null}
            <RuleEditor rules={rules} setRules={setRules} saved={source.activePrimitives} warnings={warnings} />
            {mode.kind === 'personal' && (
              <Pressable testID="builder-delete" accessibilityRole="button" onPress={remove} style={{ minHeight: touch.min, alignItems: 'center', justifyContent: 'center' }}>
                <Text tone={color.loss} style={{ fontFamily: font.semibold }}>Delete format</Text>
              </Pressable>
            )}
            {error ? <Text testID="builder-error" tone={color.loss}>{error}</Text> : null}
          </ScrollView>
          <View style={{ padding: space.gutter, paddingBottom: Math.max(insets.bottom, 16) }}>
            <Button testID="builder-edit-save" label="Save changes" loading={saving} disabled={rules.checked.length === 0 || saving} onPress={() => void save()} />
          </View>
        </>
      )}
    </View>
  );
}
