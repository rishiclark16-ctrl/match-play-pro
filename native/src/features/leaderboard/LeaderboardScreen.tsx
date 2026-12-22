/** Live leaderboard: standings, one card per game, round mix and house rules. Realtime through useRound. */
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useNetInfo } from '@react-native-community/netinfo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RoundData, UseRound } from '../../data/contracts';
import { Button, Card, Chip, EmptyState, HeroCard, LoadingState, Money, ScreenHeader, Text } from '../../ui';
import { color, font, space } from '../../theme/tokens';
import { TournamentButton } from '../tournament/TournamentButton';
import { buildBoard, customRules, gameCards, leaderHeadline, scoreMix, standings, toParText, type Mode } from './model';

export function LeaderboardScreen({ roundId, useRoundHook }: { roundId: string; useRoundHook: (id: string) => UseRound }) {
  const { state } = useRoundHook(roundId);
  if (state.status === 'loading') return <Page title="Leaderboard"><LoadingState /></Page>;
  if (state.status === 'error') {
    return <Page title="Leaderboard"><EmptyState title="Couldn't load this round" body={state.message} actionLabel="Try again" onAction={state.retry} /></Page>;
  }
  return <Board data={state.data} stale={state.stale} />;
}

function Page({ title, subtitle, right, children }: { title: string; subtitle?: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <View testID="leaderboard-screen" style={{ flex: 1, backgroundColor: color.ground }}>
      <ScreenHeader title={title} subtitle={subtitle} back right={right} />
      {children}
    </View>
  );
}

function Board({ data, stale }: { data: RoundData; stale: boolean }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const net = useNetInfo();
  const [mode, setMode] = useState<Mode>('gross');
  const board = useMemo(() => buildBoard(data), [data]);
  const rows = useMemo(() => standings(board.money.players, mode), [board, mode]);
  const cards = useMemo(() => gameCards(data, board), [data, board]);
  const mix = useMemo(() => scoreMix(data), [data]);
  const rules = useMemo(() => customRules(data), [data]);
  const offline = stale || net.isConnected === false;
  const headline = leaderHeadline(rows);
  const leader = rows.find(r => r.isLeader);

  // A leaderboard of one says nothing: back to the card.
  const solo = data.players.length < 2;
  useEffect(() => { if (solo) router.replace({ pathname: '/round/[id]', params: { id: data.round.id } }); }, [solo, data.round.id, router]);

  const badge = (
    <View testID="leaderboard-badge" style={[styles.badge, { backgroundColor: offline ? color.muted : color.limeTint }]}>
      <Text variant="label" tone={offline ? color.mutedText : color.forest}>{board.final ? 'Final' : offline ? 'Offline' : '● Live'}</Text>
    </View>
  );

  return (
    <Page title="Leaderboard" subtitle={data.round.courseName} right={badge}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: insets.bottom + 24, gap: space.row }}>
        <TournamentButton roundId={data.round.id} />
        {data.round.id.startsWith('demo') ? null : (
          <Button testID="leaderboard-chat" label="Round chat" variant="muted"
            onPress={() => router.push(`/round/${data.round.id}/chat` as never)} />
        )}
        {headline && leader ? (
          <HeroCard>
            <Text variant="label" tone={color.onForestMuted} numberOfLines={1}>{headline}</Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
              <Text variant="display" tone={color.onForest}>{toParText(leader.toPar)}</Text>
              <Text variant="label" tone={color.onForestMuted} style={{ textAlign: 'right' }}>
                {`${leader.strokes} ${mode === 'net' ? 'net' : 'strokes'}\nthru ${leader.thru}`}
              </Text>
            </View>
          </HeroCard>
        ) : null}
        {board.hasHandicaps ? (
          <View style={{ flexDirection: 'row', gap: space.row }} accessibilityRole="tablist">
            <Chip label="Gross" active={mode === 'gross'} onPress={() => setMode('gross')} />
            <Chip label="Net" active={mode === 'net'} onPress={() => setMode('net')} />
          </View>
        ) : null}

        {rows.map((r, i) => (
          <Card key={r.id} testID={`standing-${i}`}>
            <View accessible accessibilityLabel={`${r.position === '–' ? '' : `Position ${r.position}, `}${r.name}, ${r.thru ? `${toParText(r.toPar)}, thru ${r.thru}` : 'not started'}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={[styles.pos, r.isLeader && { backgroundColor: color.forest }]}>
                <Text variant="label" maxFontSizeMultiplier={1.3} tone={r.isLeader ? color.onForest : color.mutedText}>{r.position}</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text variant="body" numberOfLines={1}>{r.name}</Text>
                <Text variant="caption" muted>{r.thru ? `Thru ${r.thru} · ${r.strokes} ${mode === 'net' ? 'net' : 'strokes'}` : 'Not started'}</Text>
              </View>
              <Text variant="score" tone={r.thru ? (r.toPar < 0 ? color.forest : color.ink) : color.mutedText} style={{ fontSize: 24 }}>
                {r.thru ? toParText(r.toPar) : '–'}
              </Text>
            </View>
          </Card>
        ))}

        {cards.map(c => (
          <Card key={c.key} testID={`game-card-${c.key}`} style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
              <Text variant="body" accessibilityRole="header" style={{ fontFamily: font.bold, flexShrink: 1 }}>{c.title}</Text>
              {c.stake > 0 ? <Text variant="caption" muted>${c.stake}</Text> : null}
            </View>
            {c.status ? <Text variant="label" tone={color.forest}>{c.status}</Text> : null}
            {c.lines.map(l => (
              <View key={l.id} accessible style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text variant="caption" numberOfLines={1} style={{ flex: 1, fontSize: 14 }}>{l.name}</Text>
                {l.detail ? <Text variant="caption" muted numberOfLines={1}>{l.detail}</Text> : null}
                <Money amount={l.amount} style={{ minWidth: 56, textAlign: 'right' }} />
              </View>
            ))}
          </Card>
        ))}

        {mix.total > 0 ? (
          <Card>
            <Text variant="label" accessibilityRole="header">Round so far</Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
              {([['Birdies', mix.birdies], ['Pars', mix.pars], ['Bogeys', mix.bogeys], ['Doubles+', mix.doubles]] as const).map(([label, n]) => (
                <View key={label} accessible accessibilityLabel={`${label}: ${n}`} style={{ alignItems: 'center', flex: 1 }}>
                  <Text variant="score" style={{ fontSize: 22 }}>{n}</Text>
                  <Text variant="caption" muted>{label}</Text>
                </View>
              ))}
            </View>
          </Card>
        ) : null}

        {rules.length ? (
          <Card style={{ gap: 6 }}>
            <Text variant="body" accessibilityRole="header">Custom rules</Text>
            <Text variant="caption" muted>Settle manually</Text>
            {rules.map(r => (
              <View key={r.id} style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text variant="label" tone={color.ink}>{r.label}</Text>
                  {r.description ? <Text variant="caption" muted>{r.description}</Text> : null}
                </View>
                {r.value != null ? <Text variant="label" tone={color.ink}>${String(r.value)}</Text> : null}
              </View>
            ))}
          </Card>
        ) : null}
      </ScrollView>
    </Page>
  );
}

const styles = StyleSheet.create({
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pos: { minWidth: 36, height: 36, borderRadius: 999, backgroundColor: color.muted, alignItems: 'center', justifyContent: 'center' },
});
