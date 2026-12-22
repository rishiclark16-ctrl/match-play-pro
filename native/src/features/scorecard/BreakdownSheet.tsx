/** Money breakdown: by player or by game (web BettingBreakdownSheet). Every number from computeRoundMoney. */
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Money, Sheet } from '../../ui';
import { color, font, radius, touch } from '../../theme/tokens';
import type { LiveMoney } from './model';
import { moneyByGame } from './breakdown';
import { Card } from './parts';

export function BreakdownSheet({ visible, money, onClose }: { visible: boolean; money: LiveMoney; onClose: () => void }) {
  const [view, setView] = useState<'player' | 'game'>('player');
  const games = moneyByGame(money);
  const tab = (v: 'player' | 'game', label: string) => (
    <Pressable accessibilityRole="tab" accessibilityState={{ selected: view === v }} accessibilityLabel={label} onPress={() => setView(v)} testID={`breakdown-${v}`}
      style={{ flex: 1, minHeight: touch.min, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center', backgroundColor: view === v ? color.forest : color.muted }}>
      <Text style={{ fontSize: 15, fontFamily: font.semibold, color: view === v ? color.onForest : color.ink }}>{label}</Text>
    </Pressable>
  );
  return (
    <Sheet visible={visible} onClose={onClose} title={`Money ${money.final ? '· final' : `thru ${money.throughHole}`}`}>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 8 }}>{tab('player', 'By player')}{tab('game', 'By game')}</View>
      <ScrollView style={{ maxHeight: 460 }}>
        {view === 'player' ? money.players.map(p => (
          <Card key={p.id} style={{ marginTop: 10 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <Text style={{ fontSize: 18, fontFamily: font.semibold, fontWeight: '600', color: color.ink, flexShrink: 1 }} numberOfLines={1}>{p.name}</Text>
              <Money amount={p.total} variant="score" style={{ fontSize: 22, lineHeight: 28 }} />
            </View>
            {p.lines.length === 0 ? <Text style={{ fontSize: 15, color: color.mutedText, marginTop: 6 }}>Even in every game</Text> :
              p.lines.map(l => (
                <View key={l.game} style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
                  <Text style={{ fontSize: 15, color: color.mutedText }}>{l.game}</Text>
                  <Money amount={l.amount} style={{ fontSize: 15 }} />
                </View>
              ))}
          </Card>
        )) : games.length === 0 ? (
          <Text style={{ fontSize: 15, color: color.mutedText, marginTop: 10 }}>No money changes hands yet.</Text>
        ) : games.map(g => (
          <Card key={g.game} style={{ marginTop: 10 }} testID={`breakdown-game-${g.game}`}>
            <Text style={{ fontSize: 18, fontFamily: font.semibold, color: color.ink }}>{g.game}</Text>
            {g.rows.map(r => (
              <View key={r.id} style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
                <Text style={{ fontSize: 15, color: color.mutedText }} numberOfLines={1}>{r.name}</Text>
                <Money amount={r.amount} style={{ fontSize: 15 }} />
              </View>
            ))}
          </Card>
        ))}
      </ScrollView>
    </Sheet>
  );
}
