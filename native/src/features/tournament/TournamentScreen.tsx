/** One leaderboard across every group in the tournament. */
import { useMemo } from 'react';
import { RefreshControl, ScrollView, Share, View } from 'react-native';
import { useRouter } from 'expo-router';
import { tournamentInviteText } from '@/lib/tournament/share';
import { useTournament } from '../../data/tournament';
import { Button, Card, EmptyState, HeroCard, LoadingState, ScreenHeader, Text } from '../../ui';
import { color, font, space } from '../../theme/tokens';
import { FORMAT_LABEL, dollars, payoutLines, standingRow, standingsOf } from './model';

export function TournamentScreen({ id }: { id: string }) {
  const router = useRouter();
  const { board, status, retry } = useTournament(id);
  const standings = useMemo(() => (board ? standingsOf(board) : []), [board]);

  if (!board) {
    return (
      <View style={{ flex: 1, backgroundColor: color.ground }}>
        <ScreenHeader title="Tournament" back />
        {status === 'loading' ? <LoadingState /> : status === 'error' ? (
          <EmptyState title="Couldn't load this tournament" body="Check your signal." actionLabel="Try again" onAction={retry} />
        ) : (
          <EmptyState title="Not in this one yet" body="Only players in the tournament can see it. Add your group with its code."
            actionLabel="Enter a code" onAction={() => router.replace('/tournament/new')} />
        )}
      </View>
    );
  }

  const t = board.tournament;
  const pot = t.entryFee * standings.length;
  const share = () => { Share.share({ message: tournamentInviteText(t.name, t.joinCode) }).catch(() => {}); };
  const groups = `${board.rounds.length} ${board.rounds.length === 1 ? 'group' : 'groups'}`;

  return (
    <View testID="tournament-screen" style={{ flex: 1, backgroundColor: color.ground }}>
      <ScreenHeader title={t.name} subtitle={`${FORMAT_LABEL[t.format]} · ${groups}`} back />
      <ScrollView
        refreshControl={<RefreshControl refreshing={false} onRefresh={retry} tintColor={color.forest} />}
        contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: 40, gap: space.section }}>
        <HeroCard style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}>
          <View>
            <Text variant="label" tone={color.onForestMuted}>Code for other groups</Text>
            <Text variant="title" tone={color.lime} testID="tournament-code" style={{ letterSpacing: 3 }}>{t.joinCode}</Text>
          </View>
          {pot > 0 ? (
            <View style={{ alignItems: 'flex-end' }}>
              <Text variant="label" tone={color.onForestMuted}>Pot</Text>
              <Text variant="title" tone={color.onForest}>{dollars(pot)}</Text>
            </View>
          ) : null}
        </HeroCard>
        <Button label="Invite groups" variant="forest" onPress={share} />

        {standings.length === 0 ? (
          <Text muted>No groups yet. Share the code; each group's host adds their round.</Text>
        ) : (
          <Card style={{ padding: 0, gap: 0 }}>
            {standings.map((s, i) => {
              const r = standingRow(s, t.format);
              return (
                <View key={r.key} accessible accessibilityLabel={`${r.position} ${r.name}, ${r.detail}${r.value ? `, ${r.value}` : ''}${r.payout ? `, pays ${r.payout}` : ''}`}
                  testID={`tournament-standing-${i}`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingHorizontal: 14, borderTopWidth: i ? 1 : 0, borderTopColor: color.hairline }}>
                  <Text muted maxFontSizeMultiplier={1.4} style={{ minWidth: 34 }}>{r.position}</Text>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1}>{r.name}</Text>
                    <Text variant="caption" muted>{r.detail}</Text>
                  </View>
                  {r.payout ? <Text variant="label" tone={color.forest}>{r.payout}</Text> : null}
                  <Text variant="score" tone={r.under ? color.forest : color.ink} style={{ fontSize: 20, lineHeight: 26, minWidth: 44, textAlign: 'right' }}>{r.value}</Text>
                </View>
              );
            })}
          </Card>
        )}

        {t.entryFee > 0 ? (
          <Card>
            <Text variant="label" accessibilityRole="header">Payouts · {dollars(t.entryFee)} a player</Text>
            {payoutLines(pot, t.payouts).map(p => (
              <View key={p.place} accessible style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}>
                <Text>{p.place} · {p.share}</Text>
                {p.amount ? <Text style={{ fontFamily: font.bold }}>{p.amount}</Text> : null}
              </View>
            ))}
          </Card>
        ) : null}
        <Text variant="caption" muted>
          Each group keeps its own games and settle-up. Payouts shown are where the pot would go if it ended now; collect entry fees off the app.
        </Text>
      </ScrollView>
    </View>
  );
}
