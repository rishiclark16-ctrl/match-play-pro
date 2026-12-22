/**
 * Game settings for scorekeepers: stakes and switches per game, saved through
 * saveGames (set_round_games). The creator also manages the second scorekeeper.
 * Web: GameSettingsSheet + ManageScorekeepersSheet (keep in step).
 */
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { Button, Sheet } from '../../ui';
import { color, font, radius, touch } from '../../theme/tokens';
import type { GameConfig, Player } from '@/types/golf';
import type { WriteResult } from '../../data/contracts';
import { clampStake, gameName, togglesFor, toggleScorekeeper, updateGame, type Toggle } from './settings';
import { loadScorekeepers, saveScorekeepers } from './roundWrites';

const TOGGLE_LABEL: Record<Toggle, string> = { carryover: 'Ties carry over', autoPress: 'Auto-press when 2 down', useNet: 'Net (handicap strokes)' };

export function GameSettingsSheet({ visible, onClose, roundId, games, players, isCreator, saveGames }: {
  visible: boolean; onClose: () => void; roundId: string; games: GameConfig[]; players: Player[]; isCreator: boolean;
  saveGames: (g: GameConfig[]) => Promise<WriteResult>;
}) {
  const [draft, setDraft] = useState<GameConfig[]>(games);
  const [keepers, setKeepers] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (visible) { setDraft(games); setError(null); if (isCreator) loadScorekeepers(roundId).then(setKeepers); } }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    setSaving(true); setError(null);
    const r = await saveGames(draft);
    setSaving(false);
    if (r.ok) onClose(); else setError(r.message);
  };
  const toggleKeeper = async (p: Player, on: boolean) => {
    const next = toggleScorekeeper(keepers, p.profileId, on);
    if ('error' in next) { setError(next.error); return; }
    const before = keepers;
    setKeepers(next.ids);
    const r = await saveScorekeepers(roundId, next.ids);
    if (!r.ok) { setKeepers(before); setError(r.message); }
  };
  const others = players.filter(p => p.orderIndex !== 0);

  return (
    <Sheet visible={visible} onClose={onClose} title="Game settings">
      <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
        {draft.length === 0 && <Text style={{ fontSize: 15, color: color.mutedText }}>No games on this round.</Text>}
        {draft.map((g, i) => (
          <View key={`${g.type}-${i}`} testID={`game-settings-${g.type}`} style={{ backgroundColor: color.surface, borderRadius: radius.button, borderWidth: 1, borderColor: color.hairline, padding: 12, gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 17, fontFamily: font.semibold, color: color.ink, flex: 1 }}>{gameName(g)}</Text>
              <Text style={{ fontSize: 15, color: color.mutedText, marginRight: 6 }}>$</Text>
              <TextInput accessibilityLabel={`${gameName(g)} stake`} keyboardType="decimal-pad" testID={`game-stake-${g.type}`}
                defaultValue={String(g.stakes ?? 0)}
                onEndEditing={e => setDraft(d => updateGame(d, i, { stakes: clampStake(Number(e.nativeEvent.text)) }))}
                style={{ width: 80, minHeight: touch.min, borderRadius: radius.button, borderWidth: 1, borderColor: color.hairline, paddingHorizontal: 10, fontSize: 17, color: color.ink, textAlign: 'right' }} />
            </View>
            {togglesFor(g).map(t => (
              <View key={t} style={{ flexDirection: 'row', alignItems: 'center', minHeight: touch.min }}>
                <Text style={{ flex: 1, fontSize: 15, color: color.ink }}>{TOGGLE_LABEL[t]}</Text>
                <Switch accessibilityLabel={`${gameName(g)}: ${TOGGLE_LABEL[t]}`} value={!!g[t]} trackColor={{ true: color.forest }}
                  onValueChange={v => setDraft(d => updateGame(d, i, { [t]: v } as Partial<GameConfig>))} />
              </View>
            ))}
          </View>
        ))}

        {isCreator && others.length > 0 && (
          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: 15, fontFamily: font.semibold, color: color.ink }}>Scorekeepers</Text>
            <Text style={{ fontSize: 14, color: color.mutedText }}>You always keep score. Add one more player with an account.</Text>
            {others.map(p => {
              const on = !!p.profileId && keepers.includes(p.profileId);
              return (
                <Pressable key={p.id} disabled={!p.profileId} onPress={() => toggleKeeper(p, !on)} accessibilityRole="switch" accessibilityState={{ checked: on, disabled: !p.profileId }}
                  style={{ flexDirection: 'row', alignItems: 'center', minHeight: touch.min }}>
                  <Text style={{ flex: 1, fontSize: 15, color: p.profileId ? color.ink : color.mutedText }}>{p.name}{p.profileId ? '' : ' · guest'}</Text>
                  <Switch value={on} disabled={!p.profileId} trackColor={{ true: color.forest }} onValueChange={v => toggleKeeper(p, v)} />
                </Pressable>
              );
            })}
          </View>
        )}
        {error && <Text accessibilityRole="alert" style={{ fontSize: 15, color: color.loss }}>{error}</Text>}
        {draft.length > 0 && <Button label="Save games" onPress={save} loading={saving} testID="game-settings-save" />}
      </ScrollView>
    </Sheet>
  );
}
