/** Wolf pick bar (web scorecard/WolfPickBar.tsx). Saves through UseRound.saveGames. */
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Card, Text } from '../../ui';
import { color, font, radius, touch } from '../../theme/tokens';
import type { RoundData, UseRound } from '../../data/contracts';
import { gamesWithPick, wolfBarView, type WolfOption } from './wolfModel';

export function WolfBar({ data, hole, saveGames, onGoToHole }: { data: RoundData; hole: number; saveGames: UseRound['saveGames']; onGoToHole: (h: number) => void }) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setEditing(false); setError(null); }, [hole]);
  const v = wolfBarView(data, hole);
  if (!v) return null;
  const canEdit = data.canScore;
  const showOptions = canEdit && (!v.decided || editing);

  const pick = async (o: WolfOption) => {
    if (saving || o.disabled) return;
    Haptics.impactAsync(o.blind ? Haptics.ImpactFeedbackStyle.Heavy : Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setSaving(true); setError(null);
    const res = await saveGames(gamesWithPick(data.round.games, v, hole, o));
    setSaving(false);
    if (res.ok) setEditing(false); else setError(res.message);
  };
  const opt = (o: WolfOption, flex = 1) => (
    <Pressable key={o.key} accessibilityRole="button" accessibilityState={{ selected: o.selected, disabled: o.disabled || saving }}
      disabled={o.disabled || saving} onPress={() => pick(o)} testID={`wolf-${o.key}`}
      style={({ pressed }) => ({ flex, minHeight: 52, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6,
        backgroundColor: o.selected ? color.forest : color.muted, opacity: o.disabled ? 0.45 : pressed ? 0.8 : 1 })}>
      <Text style={{ fontFamily: font.bold, fontSize: 16, color: o.selected ? color.onForest : color.ink }} numberOfLines={1}>{o.label}</Text>
      {o.sub && <Text style={{ fontFamily: font.semibold, fontSize: 12, color: o.selected ? color.onForestMuted : color.mutedText }}>{o.sub}</Text>}
    </Pressable>
  );

  return (
    <Card style={{ marginTop: 14, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: 12, fontFamily: font.semibold, color: color.mutedText }}>Wolf · hole {hole}{v.carried > 0 ? ` · ${v.carried} carried` : ''}</Text>
          <Text style={{ fontSize: 18, fontFamily: font.extrabold, color: color.ink }} numberOfLines={1} accessibilityRole="header" testID="wolf-name">{v.wolfName} is the wolf</Text>
        </View>
        {v.decided && canEdit && !editing && (
          <Pressable accessibilityRole="button" accessibilityLabel="Change the wolf's pick" onPress={() => setEditing(true)}
            style={{ minHeight: touch.min, paddingHorizontal: 16, borderRadius: radius.button, backgroundColor: color.muted, justifyContent: 'center' }}>
            <Text style={{ fontFamily: font.semibold, fontSize: 14, color: color.ink }}>Change</Text>
          </Pressable>
        )}
      </View>
      {v.catchUp && <Text style={{ fontSize: 13, color: color.mutedText }}>Last place on points is the wolf on 17 and 18.</Text>}
      {v.decided && !editing && (
        <View testID="wolf-pick" style={{ minHeight: 48, borderRadius: radius.pill, backgroundColor: color.forest, justifyContent: 'center', paddingHorizontal: 16 }}>
          <Text style={{ fontFamily: font.bold, fontSize: 16, color: color.onForest }}>{v.pickLabel}</Text>
        </View>
      )}
      {v.needsPick && (
        <Text accessibilityRole="alert" style={{ fontSize: 14, fontFamily: font.semibold, color: color.loss }}>
          Pick needed. This hole doesn't count until the wolf's pick is in.
        </Text>
      )}
      {!v.decided && !canEdit && <Text style={{ fontSize: 14, color: color.mutedText }}>Waiting for the scorekeeper to record the pick.</Text>}
      {showOptions && (
        <>
          <View style={{ flexDirection: 'row', gap: 8 }}>{v.partners.map(o => opt(o))}</View>
          <View style={{ flexDirection: 'row', gap: 8 }}>{opt(v.lone)}{opt(v.blind)}</View>
          {editing && (
            <Pressable accessibilityRole="button" onPress={() => setEditing(false)} style={{ minHeight: touch.min, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontFamily: font.semibold, fontSize: 14, color: color.mutedText }}>Keep {v.pickLabel}</Text>
            </Pressable>
          )}
        </>
      )}
      {error && <Text accessibilityRole="alert" style={{ fontSize: 14, color: color.loss }}>{error}</Text>}
      {v.otherNeeded.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {v.otherNeeded.slice(0, 3).map(h => (
            <Pressable key={h} accessibilityRole="button" onPress={() => onGoToHole(h)}
              style={{ minHeight: touch.min, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: color.muted, justifyContent: 'center' }}>
              <Text style={{ fontFamily: font.semibold, fontSize: 14, color: color.loss }}>Hole {h} needs a pick</Text>
            </Pressable>
          ))}
          {v.otherNeeded.length > 3 && <Text style={{ alignSelf: 'center', fontSize: 14, color: color.loss }}>+{v.otherNeeded.length - 3} more</Text>}
        </View>
      )}
    </Card>
  );
}
