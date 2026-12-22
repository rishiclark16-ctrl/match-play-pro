/**
 * Results: winner, final standings, who pays who, per-game money. Mirrors web
 * RoundComplete; every number from model.ts (computeRoundMoney, final).
 */
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, ScrollView, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAuth } from '../../data';
import type { UseRound } from '../../data/contracts';
import { color, space } from '../../theme/tokens';
import { Button, Card, HeroCard, Money, ScreenHeader, Text } from '../../ui';
import { CustomRules, GhostPot, HouseGame, JunkBets, Notices } from './ExtraSections';
import { GroupTab } from './GroupTab';
import { shareViewAsImage } from './shareImage';
import { rematchText } from './rematch';
import { reviewCandidate } from './review';
import { useReviewPrompt } from './useReviewPrompt';
import { useBigSettlementNotifier } from './useBigSettlementNotifier';
import { buildResults, dollars, formatMoney, resultsShareText, type Results } from './model';

export function ResultsScreen({ roundId, useRoundHook, onViewScorecard }: {
  roundId: string; useRoundHook: (id: string) => UseRound; onViewScorecard: () => void;
}) {
  const { state } = useRoundHook(roundId);
  const insets = useSafeAreaInsets();
  const card = useRef<ComponentRef<typeof View>>(null);
  const [sharing, setSharing] = useState(false);
  const results = useMemo(() => (state.status === 'ready' ? buildResults(state.data) : null), [state]);
  const router = useRouter();
  const { userId } = useAuth();
  const data = state.status === 'ready' ? state.data : null;
  const again = useMemo(() => (data ? rematchText(data, userId) : null), [data, userId]);
  useBigSettlementNotifier(data, results, state.status === 'ready' && state.stale);
  useReviewPrompt(useMemo(() => (data && results ? reviewCandidate(data, results.settlements, userId) : null), [data, results, userId]));
  if (state.status === 'loading') {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: color.ground }}><ActivityIndicator accessibilityLabel="Loading" color={color.forest} size="large" /></View>;
  }
  if (state.status === 'error' || !results) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: color.ground }}>
        <Text variant="title" accessibilityRole="header">Couldn't load this round</Text>
        {state.status === 'error' && <Text muted style={{ marginTop: 8, textAlign: 'center' }}>{state.message}</Text>}
        {state.status === 'error' && <Button label="Try again" variant="forest" onPress={state.retry} style={{ marginTop: 20 }} />}
      </View>
    );
  }
  const shareText = () => { Share.share({ message: resultsShareText(results) }).catch(() => {}); };
  const shareImage = async () => {
    setSharing(true);
    const ok = await shareViewAsImage(card);
    setSharing(false);
    if (!ok) shareText();
  };
  return (
    <View testID="results-screen" style={{ flex: 1, backgroundColor: color.ground }}>
      <ScreenHeader title="Results" subtitle={results.courseName} back />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: 220 + insets.bottom, gap: space.section }}>
        <View ref={card} collapsable={false} style={{ gap: space.section, backgroundColor: color.ground }}>
          <Text variant="label">{`${results.courseName} · MATCH Golf`}</Text>
          <Winner r={results} />
          <SettleUp r={results} />
          <Standings r={results} />
        </View>
        <Notices notices={results.extras.notices} />
        <GroupTab roundId={roundId} courseName={results.courseName} settlements={results.settlements} players={state.data.players} />
        <GhostPot entries={results.extras.ghostEntries} total={results.ghostPot} />
        <HouseGame extras={results.extras} courseName={results.courseName} date={state.data.round.createdAt} />
        <CustomRules rules={results.extras.customRules} />
        <JunkBets extras={results.extras} />
        {results.games.map(g => (
          <Card key={g.game}>
            <Text variant="label" accessibilityRole="header">{g.game}</Text>
            {g.players.map(p => (
              <View key={p.id} accessible style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
                <Text>{p.name}</Text><Money amount={p.amount} />
              </View>
            ))}
          </Card>
        ))}
        {again ? (
          <Button testID="results-play-again" label="Play it again" variant="lime"
            onPress={() => router.push({ pathname: '/play', params: { text: again } })} />
        ) : null}
      </ScrollView>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, gap: 10, paddingHorizontal: space.gutter, paddingTop: 12,
        paddingBottom: Math.max(insets.bottom + 12, 24), backgroundColor: color.ground, borderTopWidth: 1, borderTopColor: color.hairline }}>
        <Button label="Share results" variant="primary" onPress={shareImage} loading={sharing} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button label="Share as text" variant="muted" onPress={shareText} style={{ flex: 1 }} />
          <Button label="View scorecard" variant="muted" onPress={onViewScorecard} style={{ flex: 1 }} />
        </View>
      </View>
    </View>
  );
}

function Winner({ r }: { r: Results }) {
  const top = r.totals.reduce<Results['totals'][number] | null>((b, t) => (!b || t.amount > b.amount ? t : b), null);
  return (
    <HeroCard>
      <Text tone={color.onForestMuted} variant="label">{r.tie ? 'Tied for the low round' : 'Low round'}</Text>
      <Text tone={color.lime} variant="title">{r.winners.length ? r.winners.map(w => w.name).join(' & ') : 'No scores'}</Text>
      {top && top.amount > 0.004 && <Text tone={color.onForest}>{`${top.name} won the most: ${dollars(top.amount)}`}</Text>}
    </HeroCard>
  );
}

function SettleUp({ r }: { r: Results }) {
  return (
    <Card>
      <Text variant="label" accessibilityRole="header">Settle up</Text>
      {r.settle.length === 0 ? <Text style={{ marginTop: 6 }}>All square. Nobody owes anything.</Text> :
        r.settle.map((s, i) => (
          <View key={i} testID="settle-row" accessible accessibilityLabel={`${s.from} pays ${s.to} ${s.label}`}
            style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 }}>
            <Text style={{ flexShrink: 1 }}>{`${s.from} pays ${s.to}`}</Text>
            <Text tone={color.forest} style={{ fontVariant: ['tabular-nums'] }}>{s.label}</Text>
          </View>
        ))}
    </Card>
  );
}

function Standings({ r }: { r: Results }) {
  return (
    <Card>
      <Text variant="label" accessibilityRole="header">{r.useNet ? 'Final standings · net' : 'Final standings'}</Text>
      {r.standings.map(s => (
        <View key={s.id} testID="standing-row" accessible
          accessibilityLabel={`${s.place}. ${s.name} ${s.gross}${r.useNet && s.net != null ? ` net ${s.net}` : ''}, ${formatMoney(s.money, { signed: true })}`}
          style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 10 }}>
          <Text style={{ minWidth: 22 }} maxFontSizeMultiplier={1.4} muted>{s.place}</Text>
          <Text style={{ flex: 1 }} numberOfLines={1}>{s.name}</Text>
          <Text maxFontSizeMultiplier={1.4} style={{ fontVariant: ['tabular-nums'] }}>{s.gross}</Text>
          {r.useNet && <Text muted style={{ minWidth: 60, textAlign: 'right' }} maxFontSizeMultiplier={1.4}>{s.net != null ? `net ${s.net}` : ''}</Text>}
          <Money amount={s.money} adjustsFontSizeToFit style={{ minWidth: 64, textAlign: 'right' }} />
        </View>
      ))}
    </Card>
  );
}
