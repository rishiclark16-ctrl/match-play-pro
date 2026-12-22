/**
 * Side bets on the hole: pick a bet, the amount, who won it (or who 3-putted for
 * a snake). Pro bets open the paywall. Writes prop_bets like web PropBetSheet.
 */
import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Button, Sheet } from '../../ui';
import { color, font, radius, touch } from '../../theme/tokens';
import { usePaywall, useSubscription } from '../subscription';
import { betError, betTemplates, canUseBet, getPropBetLabel, newPropBet, outcomeLine, whoPrompt, type PropBet, type PropBetType } from './sideBets';
import type { Result } from './roundWrites';

const AMOUNTS = [1, 2, 5, 10];

function Pill({ label, active, onPress, testID, dim, spoken }: { spoken?: string; label: string; active?: boolean; onPress: () => void; testID?: string; dim?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={spoken ?? label} accessibilityState={{ selected: !!active }} onPress={onPress} testID={testID}
      style={{ minHeight: touch.min, paddingHorizontal: 14, borderRadius: radius.pill, justifyContent: 'center',
        backgroundColor: active ? color.forest : color.muted, opacity: dim ? 0.6 : 1 }}>
      <Text style={{ fontSize: 15, fontFamily: font.semibold, color: active ? color.onForest : color.ink }}>{label}</Text>
    </Pressable>
  );
}

export function PropBetSheet({ visible, onClose, roundId, hole, players, propBets, userId, canScore, onAdd, onUpdate }: {
  visible: boolean; onClose: () => void; roundId: string; hole: number;
  players: { id: string; name: string }[]; propBets: PropBet[]; userId: string | null; canScore: boolean;
  onAdd: (b: PropBet) => Promise<Result>; onUpdate: (b: PropBet) => Promise<Result>;
}) {
  const { isPro } = useSubscription();
  const paywall = usePaywall();
  const [type, setType] = useState<PropBetType | null>(null);
  const [stakes, setStakes] = useState(2);
  const [desc, setDesc] = useState('');
  const [winner, setWinner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const onHole = propBets.filter(b => b.holeNumber === hole);
  const name = (id?: string | null) => players.find(p => p.id === id)?.name.split(' ')[0] ?? '';

  const reset = () => { setType(null); setStakes(2); setDesc(''); setWinner(null); setError(null); };
  const pick = (t: PropBetType) => {
    if (!canUseBet(t, isPro)) { paywall.open(getPropBetLabel(t)); return; }
    setType(t); setError(null);
  };
  const save = async () => {
    if (!type) return;
    const err = betError(type, stakes, desc);
    if (err) { setError(err); return; }
    setSaving(true);
    const r = await onAdd(newPropBet({ roundId, type, holeNumber: hole, stakes, description: type === 'custom' ? desc : null, winnerId: winner, createdBy: userId }));
    setSaving(false);
    if (r.ok) reset(); else setError(r.message);
  };

  return (
    <Sheet visible={visible} onClose={() => { reset(); onClose(); }} title={`Side bets · hole ${hole}`}>
      <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
        {onHole.map(b => (
          <View key={b.id} testID={`side-bet-${b.type}`} style={{ backgroundColor: color.surface, borderRadius: radius.button, borderWidth: 1, borderColor: color.hairline, padding: 12, gap: 8 }}>
            <Text style={{ fontSize: 16, fontFamily: font.semibold, color: color.ink }}>
              {b.type === 'custom' && b.description ? b.description : getPropBetLabel(b.type)} · ${b.stakes}
            </Text>
            <Text style={{ fontSize: 14, color: color.mutedText }}>{b.winnerId ? outcomeLine(b.type, name(b.winnerId), b.stakes) : whoPrompt(b.type)}</Text>
            {canScore && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {players.map(p => (
                  <Pill key={p.id} label={p.name.split(' ')[0]} active={b.winnerId === p.id}
                    onPress={() => onUpdate({ ...b, winnerId: b.winnerId === p.id ? null : p.id })} />
                ))}
              </View>
            )}
          </View>
        ))}

        {canScore && !type && (
          <>
            <Text style={{ fontSize: 15, fontFamily: font.semibold, color: color.ink }}>Add a bet</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {betTemplates().map(t => (
                <Pill key={t.type} testID={`side-bet-pick-${t.type}`} label={`${t.icon} ${t.label}${t.pro && !isPro ? ' · Pro' : ''}`} spoken={`${t.label}${t.pro && !isPro ? ', Pro' : ''}`}
                  dim={t.pro && !isPro} onPress={() => pick(t.type)} />
              ))}
            </View>
          </>
        )}

        {canScore && type && (
          <View style={{ gap: 10 }}>
            <Text style={{ fontSize: 17, fontFamily: font.bold, color: color.ink }}>{getPropBetLabel(type)}</Text>
            {type === 'custom' && (
              <TextInput value={desc} onChangeText={setDesc} placeholder="What's the bet?" maxLength={80} testID="side-bet-description" accessibilityLabel="Describe the bet" placeholderTextColor={color.mutedText}
                style={{ minHeight: touch.min, borderRadius: radius.button, borderWidth: 1, borderColor: color.hairline, backgroundColor: color.surface, paddingHorizontal: 12, fontSize: 16, color: color.ink }} />
            )}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {AMOUNTS.map(a => <Pill key={a} label={`$${a}`} active={stakes === a} onPress={() => setStakes(a)} testID={`side-bet-amount-${a}`} />)}
            </View>
            <Text style={{ fontSize: 15, color: color.mutedText }}>{whoPrompt(type)} (you can pick later)</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {players.map(p => <Pill key={p.id} label={p.name.split(' ')[0]} active={winner === p.id} onPress={() => setWinner(winner === p.id ? null : p.id)} testID={`side-bet-winner-${p.id}`} />)}
            </View>
            {winner && <Text style={{ fontSize: 15, color: color.ink }}>{outcomeLine(type, name(winner), stakes)}</Text>}
            {error && <Text accessibilityRole="alert" style={{ fontSize: 15, color: color.loss }}>{error}</Text>}
            <Button label="Add bet" onPress={save} loading={saving} testID="side-bet-save" />
            <Button label="Back" variant="muted" onPress={reset} />
          </View>
        )}
        {!canScore && onHole.length === 0 && <Text style={{ fontSize: 15, color: color.mutedText }}>No side bets on this hole.</Text>}
      </ScrollView>
    </Sheet>
  );
}
