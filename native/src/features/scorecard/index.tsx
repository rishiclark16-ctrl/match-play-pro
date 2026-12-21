/**
 * Scorecard: the most important screen. Data only through the UseRound contract;
 * every number from the pure model (model.ts) and the shared money engine.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, PanResponder, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import type { RoundData, UseRound } from '../../data/contracts';
import { color, font, moneyColor, radius, space, touch } from '../../theme/tokens';
import { computeRoundMoney, formatMoney } from '../../engine';
import { holeView, liveMoney, openingHole, shortName, stepScore, totalHolesOf, type LiveMoney } from './model';
import { Card, PlayerScoreRow, styles as s } from './parts';
import { useDemoRound } from './useDemoRound';

export { useDemoRound } from './useDemoRound';

const tick = () => { Haptics.selectionAsync().catch(() => {}); };

export function ScorecardScreen({ roundId, useRoundHook = useDemoRound }: { roundId: string; useRoundHook?: (id: string) => UseRound }) {
  return <SafeAreaProvider><Body roundId={roundId} useRoundHook={useRoundHook} /></SafeAreaProvider>;
}

function Body({ roundId, useRoundHook }: { roundId: string; useRoundHook: (id: string) => UseRound }) {
  const { state, setScore, pendingCount } = useRoundHook(roundId);
  const insets = useSafeAreaInsets();
  if (state.status === 'loading') {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: color.ground }}><ActivityIndicator color={color.forest} size="large" /></View>;
  }
  if (state.status === 'error') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: color.ground }}>
        <Text style={{ fontSize: 20, fontFamily: font.bold, fontWeight: '700', color: color.ink }}>Couldn't load this round</Text>
        <Text style={{ fontSize: 16, color: color.mutedText, marginTop: 8, textAlign: 'center' }}>{state.message}</Text>
        <Pressable onPress={state.retry} accessibilityRole="button" style={{ marginTop: 20, minHeight: touch.min, paddingHorizontal: 24, justifyContent: 'center', borderRadius: radius.button, backgroundColor: color.forest }}>
          <Text style={{ color: color.onForest, fontSize: 17, fontFamily: font.semibold, fontWeight: '600' }}>Try again</Text>
        </Pressable>
      </View>
    );
  }
  return <Card_ data={state.data} stale={state.stale} pendingCount={pendingCount} setScore={setScore} insets={insets} />;
}

function Card_({ data, stale, pendingCount, setScore, insets }: {
  data: RoundData; stale: boolean; pendingCount: number; insets: { top: number; bottom: number };
  setScore: UseRound['setScore'];
}) {
  const total = totalHolesOf(data);
  const [hole, setHole] = useState(() => openingHole(data));
  const [sheet, setSheet] = useState(false);
  const opened = useRef(data.round.id);
  useEffect(() => { // a different round: resume it
    if (opened.current !== data.round.id) { opened.current = data.round.id; setHole(openingHole(data)); }
  }, [data]);

  const players = useMemo(() => computeRoundMoney({ round: data.round, players: data.players, scores: [], propBets: [] }).players, [data.round, data.players]);
  const view = useMemo(() => holeView(data, hole, players), [data, hole, players]);
  const money = useMemo(() => liveMoney(data, hole), [data, hole]);
  const go = (h: number) => { const n = Math.max(1, Math.min(total, h)); if (n !== hole) { setHole(n); tick(); } };
  const goRef = useRef(go); goRef.current = go;
  const holeRef = useRef(hole); holeRef.current = hole;
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 24 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
    onPanResponderRelease: (_, g) => { if (g.dx < -60) goRef.current(holeRef.current + 1); else if (g.dx > 60) goRef.current(holeRef.current - 1); },
  })).current;

  const onStep = (playerId: string, d: 1 | -1) => {
    const row = view.rows.find(r => r.id === playerId)!;
    const next = stepScore(row.score, d, view.par, row.strokes);
    if (next === row.score) return;
    setScore(playerId, hole, next);
    tick();
  };
  const canScore = data.canScore;
  const isLast = hole >= total;

  return (
    <View style={{ flex: 1, backgroundColor: color.ground }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: space.gutter, paddingBottom: 140 + insets.bottom }} {...pan.panHandlers}>
        <Text style={{ fontSize: 15, color: color.mutedText, fontFamily: font.medium, fontWeight: '500', marginBottom: 10 }} numberOfLines={1}>
          {data.round.courseName}
        </Text>
        {(pendingCount > 0 || stale) && (
          <View accessibilityLiveRegion="polite" style={{ backgroundColor: color.limeTint, borderRadius: radius.button, padding: 12, marginBottom: 10 }}>
            <Text style={{ fontSize: 15, color: color.ink, fontFamily: font.medium, fontWeight: '500' }}>
              {stale ? 'No connection · showing saved card' : 'Saving…'}{pendingCount > 0 ? ` · ${pendingCount} score${pendingCount > 1 ? 's' : ''} queued` : ''}
            </Text>
          </View>
        )}
        {!canScore && (
          <View style={{ backgroundColor: color.muted, borderRadius: radius.button, padding: 12, marginBottom: 10 }}>
            <Text style={{ fontSize: 15, color: color.ink, fontFamily: font.medium, fontWeight: '500' }}>View only · the scorekeeper enters scores</Text>
          </View>
        )}

        <Hero hole={hole} total={total} par={view.par} yards={view.yards} si={view.si} onPrev={() => go(hole - 1)} onNext={() => go(hole + 1)} />

        <Card style={{ marginTop: space.section }}>
          {view.rows.map(r => <PlayerScoreRow key={r.id} row={r} canScore={canScore} onStep={d => onStep(r.id, d)} />)}
        </Card>

        <MoneyStrip money={money} onPress={() => setSheet(true)} />
      </ScrollView>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.gutter, paddingTop: 12, paddingBottom: Math.max(insets.bottom, 16), backgroundColor: color.ground, borderTopWidth: 1, borderTopColor: color.hairline }}>
        <Pressable accessibilityRole="button" onPress={() => go(hole + 1)} disabled={isLast}
          style={({ pressed }) => ({ height: touch.cta, borderRadius: radius.cta, alignItems: 'center', justifyContent: 'center',
            backgroundColor: isLast ? color.muted : view.complete ? color.forest : color.ink, opacity: pressed ? 0.85 : 1 })}>
          <Text style={{ fontSize: 18, fontFamily: font.bold, fontWeight: '700', color: isLast ? color.mutedText : color.onForest }}>
            {isLast ? 'Last hole' : `Next hole · ${hole + 1}`}
          </Text>
        </Pressable>
      </View>

      <BreakdownSheet visible={sheet} money={money} onClose={() => setSheet(false)} bottom={insets.bottom} />
    </View>
  );
}

function NavButton({ label, glyph, onPress, disabled }: { label: string; glyph: string; onPress: () => void; disabled: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={disabled}
      style={{ width: touch.min + 4, height: touch.min + 4, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.3 : 1 }}>
      <Text style={{ color: color.onForest, fontSize: 26, lineHeight: 30, fontWeight: '600' }}>{glyph}</Text>
    </Pressable>
  );
}

function Hero({ hole, total, par, yards, si, onPrev, onNext }: { hole: number; total: number; par: number; yards?: number; si?: number; onPrev: () => void; onNext: () => void }) {
  const stat = (label: string, value: string | number) => (
    <View style={{ flex: 1 }}>
      <Text style={{ color: color.onForestMuted, fontSize: 13, fontFamily: font.medium, fontWeight: '500' }}>{label}</Text>
      <Text style={[s.num, { color: color.onForest, fontSize: 24 }]}>{value}</Text>
    </View>
  );
  return (
    <View style={{ backgroundColor: color.forest, borderRadius: radius.hero, padding: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <NavButton label="Previous hole" glyph="‹" onPress={onPrev} disabled={hole <= 1} />
        <View style={{ flex: 1, alignItems: 'center' }} accessible accessibilityRole="header" accessibilityLabel={`Hole ${hole} of ${total}`}>
          <Text style={{ color: color.onForestMuted, fontSize: 14, fontFamily: font.medium, fontWeight: '500' }}>Hole</Text>
          <Text style={[s.num, { color: color.lime, fontSize: 72, lineHeight: 80, fontFamily: font.extrabold, fontWeight: '800' }]}>{hole}</Text>
          <Text style={{ color: color.onForestMuted, fontSize: 14, fontFamily: font.medium, fontWeight: '500' }}>of {total}</Text>
        </View>
        <NavButton label="Next hole" glyph="›" onPress={onNext} disabled={hole >= total} />
      </View>
      <View style={{ flexDirection: 'row', marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.15)' }}>
        {stat('Par', par)}{stat('Yards', yards ?? '—')}{stat('Stroke index', si ?? '—')}
      </View>
    </View>
  );
}

function MoneyStrip({ money, onPress }: { money: LiveMoney; onPress: () => void }) {
  const allEven = money.players.every(p => Math.abs(p.total) < 0.005);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Live money. Shows who's up by game." onPress={onPress} style={{ marginTop: space.section }}>
      <Card style={{ padding: 16 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <Text style={{ fontSize: 16, fontFamily: font.bold, fontWeight: '700', color: color.ink }}>{money.final ? 'Final money' : 'Live money'}</Text>
          <Text style={{ fontSize: 14, color: color.mutedText }}>{money.final ? 'All holes' : `Thru ${money.throughHole}`} · Details ›</Text>
        </View>
        {allEven ? <Text style={{ fontSize: 16, color: color.ink }}>All even</Text> : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 }}>
            {money.players.map(p => (
              <View key={p.id} style={{ width: '50%', paddingRight: 8 }}>
                <Text style={{ fontSize: 14, color: color.mutedText }} numberOfLines={1}>{shortName(p.name)}</Text>
                <Text style={[s.num, { fontSize: 24, color: moneyColor(p.total) }]}>{p.label}</Text>
              </View>
            ))}
          </View>
        )}
      </Card>
    </Pressable>
  );
}

function BreakdownSheet({ visible, money, onClose, bottom }: { visible: boolean; money: LiveMoney; onClose: () => void; bottom: number }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(15,31,23,0.4)' }} onPress={onClose} accessibilityLabel="Close" />
      <View style={{ backgroundColor: color.ground, borderTopLeftRadius: radius.hero, borderTopRightRadius: radius.hero, padding: space.gutter, paddingBottom: Math.max(bottom, 20), maxHeight: '80%' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
          <Text style={{ flex: 1, fontSize: 22, fontFamily: font.bold, fontWeight: '700', color: color.ink }} accessibilityRole="header">
            Money {money.final ? '· final' : `thru ${money.throughHole}`}
          </Text>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close"
            style={{ width: touch.min, height: touch.min, borderRadius: 999, backgroundColor: color.muted, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 20, color: color.ink }}>✕</Text>
          </Pressable>
        </View>
        <ScrollView>
          {money.players.map(p => (
            <Card key={p.id} style={{ padding: 16, marginTop: 10 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <Text style={{ fontSize: 18, fontFamily: font.semibold, fontWeight: '600', color: color.ink, flexShrink: 1 }} numberOfLines={1}>{p.name}</Text>
                <Text style={[s.num, { fontSize: 22, color: moneyColor(p.total) }]}>{p.label}</Text>
              </View>
              {p.lines.length === 0 ? <Text style={{ fontSize: 15, color: color.mutedText, marginTop: 6 }}>Even in every game</Text> :
                p.lines.map(l => (
                  <View key={l.game} style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
                    <Text style={{ fontSize: 15, color: color.mutedText }}>{l.game}</Text>
                    <Text style={[s.num, { fontSize: 15, color: moneyColor(l.amount) }]}>{formatMoney(l.amount)}</Text>
                  </View>
                ))}
            </Card>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
}

