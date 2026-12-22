/**
 * Scorecard: the most important screen. Data only through the UseRound contract;
 * every number from the pure model (model.ts) and the shared money engine.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, PanResponder, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import type { RoundData, UseRound } from '../../data/contracts';
import { useAuth } from '../../data/auth';
import { color, font, moneyColor, radius, space, touch } from '../../theme/tokens';
import { computeRoundMoney, formatMoney } from '../../engine';
import { Button, HeroCard, Money, Sheet } from '../../ui';
import { holeView, liveMoney, openingHole, shortName, stepScore, totalHolesOf, type LiveMoney } from './model';
import { Card, PlayerScoreRow, styles as s } from './parts';
import { useDemoRound } from './useDemoRound';
import { WolfBar } from './WolfBar';
import { RoundActions } from '../join/RoundActions';
import { VoiceScoring } from '../voice';
import { TournamentButton } from '../tournament/TournamentButton';
import { useScorecardExtras } from './useScorecardExtras';
import { PropBetSheet } from './PropBetSheet';
import { GameSettingsSheet } from './GameSettingsSheet';
import { BreakdownSheet } from './BreakdownSheet';
import { TourModal } from '../tutorial/TourModal';
import { scorecardSteps } from '../tutorial/copy';
import { useTour } from '../tutorial/useTour';

export { useDemoRound } from './useDemoRound';

const tick = () => { Haptics.selectionAsync().catch(() => {}); };

export function ScorecardScreen({ roundId, useRoundHook = useDemoRound, onFinished }: { roundId: string; useRoundHook?: (id: string) => UseRound; onFinished?: () => void }) {
  return <SafeAreaProvider><Body roundId={roundId} useRoundHook={useRoundHook} onFinished={onFinished} /></SafeAreaProvider>;
}

function Body({ roundId, useRoundHook, onFinished }: { roundId: string; useRoundHook: (id: string) => UseRound; onFinished?: () => void }) {
  const { state, setScore, pendingCount, finishRound, saveGames } = useRoundHook(roundId);
  const insets = useSafeAreaInsets();
  if (state.status === 'loading') {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: color.ground }}><ActivityIndicator accessibilityLabel="Loading" color={color.forest} size="large" /></View>;
  }
  if (state.status === 'error') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: color.ground }}>
        <Text accessibilityRole="header" style={{ fontSize: 20, fontFamily: font.bold, fontWeight: '700', color: color.ink }}>Couldn't load this round</Text>
        <Text style={{ fontSize: 16, color: color.mutedText, marginTop: 8, textAlign: 'center' }}>{state.message}</Text>
        <Button label="Try again" variant="forest" onPress={state.retry} style={{ marginTop: 20 }} />
      </View>
    );
  }
  return <Card_ data={state.data} stale={state.stale} pendingCount={pendingCount} setScore={setScore} finishRound={finishRound} saveGames={saveGames} insets={insets} onFinished={onFinished} />;
}

function Card_({ data: loaded, stale, pendingCount, setScore: rawSetScore, finishRound, saveGames, insets, onFinished }: {
  onFinished?: () => void;
  data: RoundData; stale: boolean; pendingCount: number; insets: { top: number; bottom: number };
  setScore: UseRound['setScore']; finishRound: UseRound['finishRound']; saveGames: UseRound['saveGames'];
}) {
  const [hole, setHole] = useState(() => openingHole(loaded));
  const { userId } = useAuth();
  // Once ever, on a real live card the golfer is part of (never demo or spectating).
  const scorecardTour = useTour('scorecard', userId, !loaded.round.id.startsWith('demo') && loaded.round.status !== 'complete'
    && (loaded.round.createdBy === userId || loaded.players.some(p => p.profileId === userId)), 800);
  const extras = useScorecardExtras(loaded, rawSetScore, saveGames, hole);
  const { data, setScore } = extras;
  const [betsOpen, setBetsOpen] = useState(false);
  const [gamesOpen, setGamesOpen] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);
  const onFinish = async () => {
    setFinishing(true); setFinishError(null);
    const res = await finishRound();
    setFinishing(false);
    if (res.ok) { setConfirmFinish(false); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); extras.afterFinish(); onFinished?.(); }
    else setFinishError(res.message);
  };
  const total = totalHolesOf(data);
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
    if (next === row.score) return;  // null → null: nothing to clear
    setScore(playerId, hole, next);
    tick();
  };
  const canScore = data.canScore;
  const isLast = hole >= total;
  const finished = data.round.status === 'complete';

  return (
    <View style={{ flex: 1, backgroundColor: color.ground }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: space.gutter, paddingBottom: 230 + insets.bottom }} {...pan.panHandlers}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <Text style={{ flex: 1, fontSize: 15, color: color.mutedText, fontFamily: font.medium, fontWeight: '500' }} numberOfLines={1}>
            {data.round.courseName}
          </Text>
          <TournamentButton roundId={data.round.id} />
        </View>
        <RoundActions data={data} holdInvite={!scorecardTour.settled} />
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

        {extras.notice && (
          <View accessibilityLiveRegion="polite" testID="press-notice" style={{ backgroundColor: color.limeTint, borderRadius: radius.button, padding: 12, marginBottom: 10 }}>
            <Text style={{ fontSize: 15, color: color.ink, fontFamily: font.semibold }}>{extras.notice}</Text>
          </View>
        )}
        <Hero hole={hole} total={total} par={view.par} yards={view.yards} si={view.si} onPrev={() => go(hole - 1)} onNext={() => go(hole + 1)} />

        {canScore && !data.round.id.startsWith('demo') ? <VoiceScoring players={players.map(p => ({ id: p.id, name: p.name }))} hole={hole} par={view.par} setScore={setScore} /> : null}

        <Card style={{ marginTop: space.section, padding: 0, gap: 0, overflow: 'hidden' }}>
          {view.rows.map(r => (
            <PlayerScoreRow key={r.id} row={r} par={view.par} canScore={canScore}
              onStep={d => onStep(r.id, d)} onClear={() => { setScore(r.id, hole, null); tick(); }} />
          ))}
        </Card>

        <View style={{ flexDirection: 'row', gap: 8, marginTop: space.section }}>
          <ToolButton label={`Side bets${data.propBets.filter(b => b.holeNumber === hole).length ? ` · ${data.propBets.filter(b => b.holeNumber === hole).length}` : ''}`} testID="open-side-bets" onPress={() => setBetsOpen(true)} />
          {canScore && data.round.games.length > 0 && <ToolButton label="Game settings" testID="open-game-settings" onPress={() => setGamesOpen(true)} />}
        </View>

        <WolfBar data={data} hole={hole} saveGames={saveGames} onGoToHole={go} />
      </ScrollView>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.gutter, paddingTop: 12, paddingBottom: Math.max(insets.bottom, 16), backgroundColor: color.ground, borderTopWidth: 1, borderTopColor: color.hairline }}>
        <MoneyStrip money={money} onPress={() => setSheet(true)} />
        {isLast && finished ? (
          <View style={{ height: touch.cta, borderRadius: radius.cta, alignItems: 'center', justifyContent: 'center', backgroundColor: color.muted }}>
            <Text style={{ fontSize: 18, fontFamily: font.bold, fontWeight: '700', color: color.ink }}>Round finished</Text>
          </View>
        ) : isLast && canScore ? (
          <Button label="Finish round" variant="primary" onPress={() => { setFinishError(null); setConfirmFinish(true); }} />
        ) : isLast ? (
          <View style={{ minHeight: touch.cta, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 16, fontFamily: font.semibold, color: color.mutedText }}>The scorekeeper finishes the round</Text>
          </View>
        ) : (
          <Pressable accessibilityRole="button" accessibilityLabel={`Next hole · ${hole + 1}`} onPress={() => go(hole + 1)}
            style={({ pressed }) => ({ minHeight: touch.cta, borderRadius: radius.cta, alignItems: 'center', justifyContent: 'center',
              backgroundColor: view.complete ? color.forest : color.ink, opacity: pressed ? 0.85 : 1 })}>
            <Text style={{ fontSize: 18, fontFamily: font.bold, fontWeight: '700', color: color.onForest }}>{`Next hole · ${hole + 1}`}</Text>
          </Pressable>
        )}
      </View>

      <BreakdownSheet visible={sheet} money={money} onClose={() => setSheet(false)} />
      <TourModal visible={scorecardTour.visible} steps={scorecardSteps(data.players.map(p => p.name))} lastLabel="Start Scoring" onClose={scorecardTour.close} />
      <PropBetSheet visible={betsOpen} onClose={() => setBetsOpen(false)} roundId={data.round.id} hole={hole}
        players={data.players.map(p => ({ id: p.id, name: p.name }))} propBets={data.propBets} userId={extras.userId}
        canScore={canScore} onAdd={extras.addBet} onUpdate={extras.updateBet} />
      <GameSettingsSheet visible={gamesOpen} onClose={() => setGamesOpen(false)} roundId={data.round.id} games={data.round.games}
        players={data.players} isCreator={extras.isCreator} saveGames={saveGames} />
      <Sheet visible={confirmFinish} onClose={() => setConfirmFinish(false)} title="Finish the round?">
        <Text style={{ fontSize: 16, color: color.mutedText }}>
          {view.complete ? 'Everyone has a score on every hole.' : 'Some holes have no score yet. They won\'t count.'} Money settles up on the results.
        </Text>
        {finishError && <Text accessibilityRole="alert" style={{ fontSize: 15, color: color.loss }}>{finishError}</Text>}
        <Button label="Finish round" onPress={onFinish} loading={finishing} />
        <Button label="Keep scoring" variant="muted" onPress={() => setConfirmFinish(false)} />
      </Sheet>
    </View>
  );
}

function NavButton({ label, glyph, onPress, disabled }: { label: string; glyph: string; onPress: () => void; disabled: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={disabled}
      style={{ width: touch.min + 4, height: touch.min + 4, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.3 : 1 }}>
      <Text allowFontScaling={false} style={{ color: color.onForest, fontSize: 26, lineHeight: 30, fontWeight: '600' }}>{glyph}</Text>
    </Pressable>
  );
}

function Hero({ hole, total, par, yards, si, onPrev, onNext }: { hole: number; total: number; par: number; yards?: number; si?: number; onPrev: () => void; onNext: () => void }) {
  const stat = (label: string, value: string | number) => (
    <View style={{ flex: 1 }}>
      <Text maxFontSizeMultiplier={1.4} style={{ color: color.onForestMuted, fontSize: 13, fontFamily: font.medium, fontWeight: '500' }}>{label}</Text>
      <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[s.num, { color: color.onForest, fontSize: 24 }]}>{value}</Text>
    </View>
  );
  return (
    <HeroCard style={{ gap: 0 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <NavButton label="Previous hole" glyph="‹" onPress={onPrev} disabled={hole <= 1} />
        <View style={{ flex: 1, alignItems: 'center' }} accessible accessibilityRole="header" accessibilityLabel={`Hole ${hole} of ${total}`} testID={`scorecard-hole-${hole}`}>
          <Text style={{ color: color.onForestMuted, fontSize: 14, fontFamily: font.medium, fontWeight: '500' }}>Hole</Text>
          <Text maxFontSizeMultiplier={1.1} style={[s.num, { color: color.lime, fontSize: 72, lineHeight: 80, fontFamily: font.extrabold, fontWeight: '800' }]}>{hole}</Text>
          <Text style={{ color: color.onForestMuted, fontSize: 14, fontFamily: font.medium, fontWeight: '500' }}>of {total}</Text>
        </View>
        <NavButton label="Next hole" glyph="›" onPress={onNext} disabled={hole >= total} />
      </View>
      <View style={{ flexDirection: 'row', marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.15)' }}>
        {stat('Par', par)}{stat('Yards', yards ?? '—')}{stat('Stroke index', si ?? '—')}
      </View>
    </HeroCard>
  );
}

/** Compact, pinned above the CTA so it stays on screen on an iPhone SE. */
function MoneyStrip({ money, onPress }: { money: LiveMoney; onPress: () => void }) {
  const allEven = money.players.every(p => Math.abs(p.total) < 0.005);
  const spoken = allEven ? 'All even' : money.players.map(p => `${p.name} ${formatMoney(p.total)}`).join(', ');
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${money.final ? 'Final money' : `Live money thru ${money.throughHole}`}. ${spoken}. Shows who's up by game.`} onPress={onPress} testID="money-strip"
      style={({ pressed }) => ({ marginBottom: 10, minHeight: touch.min, borderRadius: radius.button, borderWidth: 1, borderColor: color.hairline,
        backgroundColor: color.surface, paddingHorizontal: 12, paddingVertical: 8, opacity: pressed ? 0.85 : 1 })}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
        <Text style={{ fontSize: 13, fontFamily: font.bold, fontWeight: '700', color: color.ink }}>{money.final ? 'Final money' : `Live money · thru ${money.throughHole}`}</Text>
        <Text style={{ fontSize: 13, color: color.mutedText }}>Details ›</Text>
      </View>
      {allEven ? <Text style={{ fontSize: 15, color: color.ink }}>All even</Text> : (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {money.players.map(p => (
            <View key={p.id} style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontSize: 12, color: color.mutedText }} numberOfLines={1}>{shortName(p.name).split(' ')[0]}</Text>
              <Money amount={p.total} adjustsFontSizeToFit style={{ fontSize: 17, lineHeight: 22, fontFamily: font.bold }} />
            </View>
          ))}
        </View>
      )}
    </Pressable>
  );
}

function ToolButton({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} testID={testID}
      style={({ pressed }) => ({ flex: 1, minHeight: touch.min, borderRadius: radius.button, borderWidth: 1, borderColor: color.hairline,
        backgroundColor: color.surface, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}>
      <Text style={{ fontSize: 15, fontFamily: font.semibold, color: color.ink }}>{label}</Text>
    </Pressable>
  );
}
