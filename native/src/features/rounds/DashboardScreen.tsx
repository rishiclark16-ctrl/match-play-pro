import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth, useRound } from '../../data';
import type { UseRound } from '../../data/contracts';
import { Button, Card, EmptyState, LoadingState, Money, ScreenHeader, Text } from '../../ui';
import { color, font, radius, space, touch } from '../../theme/tokens';
import { buildDashboard, type Dashboard, type HoleTotals } from './dashboardModel';
import { buildResults, type Results } from '../results/model';
import { CustomRules, GhostPot, HouseGame, JunkBets } from '../results/ExtraSections';
import { Tabs } from './Tabs';
import { confirmDeleteRound } from './deleteRound';

const NAME_W = 96, CELL_W = 34, SUM_W = 44;
const TABS = [['scorecard', 'Scorecard'], ['games', 'Games'], ['money', 'Money']] as const;
type Tab = (typeof TABS)[number][0];

/** /round/:id/dashboard: a finished round's scorecard and money. */
export function DashboardScreen({ roundId, useRoundHook = useRound }: { roundId: string; useRoundHook?: (id: string) => UseRound }) {
  const router = useRouter();
  const { state } = useRoundHook(roundId);
  const { userId } = useAuth();
  const [tab, setTab] = useState<Tab>('scorecard');
  const dash = useMemo(() => (state.status === 'ready' ? buildDashboard(state.data) : null), [state]);
  const results = useMemo(() => (state.status === 'ready' ? buildResults(state.data) : null), [state]);
  const round = state.status === 'ready' ? state.data.round : null;
  const mine = !!userId && !!round && round.createdBy === userId;

  let body: React.ReactNode;
  if (state.status === 'loading') body = <LoadingState />;
  else if (state.status === 'error') body = <EmptyState title="Couldn't load this round" body={state.message} actionLabel="Try again" onAction={state.retry} />;
  else if (dash && results && round) body = (
    <>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      {tab === 'scorecard' ? <Grid dash={dash} /> : null}
      {tab === 'games' ? <Games results={results} date={round.createdAt} /> : null}
      {tab === 'money' ? <MoneyTab dash={dash} results={results} /> : null}
      <Button variant="muted" label="Results and settle-up" testID="dashboard-results"
        onPress={() => router.push({ pathname: '/round/[id]/complete', params: { id: roundId } })} />
      {mine ? (
        <Pressable testID="dashboard-delete" accessibilityRole="button" accessibilityLabel="Delete round"
          onPress={() => confirmDeleteRound(roundId, userId!, dash.courseName, () => router.replace('/'))}
          style={{ minHeight: touch.min, alignItems: 'center', justifyContent: 'center' }}>
          <Text tone={color.loss}>Delete round</Text>
        </Pressable>
      ) : null}
    </>
  );

  return (
    <View testID="dashboard-screen" style={{ flex: 1, backgroundColor: color.ground }}>
      <ScreenHeader title={dash?.courseName ?? 'Scorecard'} subtitle={dash && !dash.complete ? 'Live round' : 'Final'} back />
      <ScrollView contentContainerStyle={{ padding: space.gutter, paddingTop: 0, gap: space.section, paddingBottom: 40 }}>{body}</ScrollView>
    </View>
  );
}

/** A column's value in a per-hole row: keys are h<hole>, out, in, tot. */
const holeValue = (key: string, t: HoleTotals) =>
  key === 'out' ? t.out : key === 'in' ? t.in : key === 'tot' ? t.total : t.cells[Number(key.slice(1)) - 1];

function Games({ results, date }: { results: Results; date: Date | string }) {
  const empty = !results.games.length && !results.extras.houseGame.length && !results.extras.customRules.length && !results.extras.junk.length;
  return (
    <View testID="dashboard-games" style={{ gap: space.section }}>
      {empty ? <Card><Text>No money games in this round.</Text></Card> : null}
      {results.games.map(g => (
        <Card key={g.game}>
          <Text variant="label">{g.game}</Text>
          {g.players.map(p => (
            <View key={p.id} style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
              <Text>{p.name}</Text><Money amount={p.amount} />
            </View>
          ))}
        </Card>
      ))}
      <HouseGame extras={results.extras} courseName={results.courseName} date={date} />
      <CustomRules rules={results.extras.customRules} />
      <JunkBets extras={results.extras} />
    </View>
  );
}

function MoneyTab({ dash, results }: { dash: Dashboard; results: Results }) {
  return (
    <>
      <Card testID="dashboard-money">
        <Text variant="label">Money</Text>
        {[...dash.rows].sort((a, b) => b.money - a.money).map(r => (
          <View key={r.id} testID={`dashboard-money-${r.id}`} accessible accessibilityLabel={`${r.name} ${r.money}`}
            style={{ flexDirection: 'row', alignItems: 'center', minHeight: 40 }}>
            <Text style={{ flex: 1 }}>{r.name}</Text>
            <Text muted style={{ marginRight: 14 }}>{r.total || '—'}</Text>
            <Money amount={r.money} />
          </View>
        ))}
      </Card>
      <Card testID="dashboard-settle">
        <Text variant="label">Settle up</Text>
        {results.settle.length === 0 ? <Text style={{ marginTop: 6 }}>All square. Nobody owes anything.</Text> :
          results.settle.map((s, i) => (
            <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44, gap: 8 }}>
              <Text style={{ flexShrink: 1 }}>{`${s.from} pays ${s.to}`}</Text>
              <Text tone={color.forest} style={{ fontVariant: ['tabular-nums'] }}>{s.label}</Text>
            </View>
          ))}
      </Card>
      <GhostPot entries={results.extras.ghostEntries} total={results.ghostPot} />
    </>
  );
}

function Grid({ dash }: { dash: Dashboard }) {
  const split = dash.parIn != null;
  const cols: Array<{ key: string; w: number; label: string; par: number; get: (r: Dashboard['rows'][number]) => number | null; sum?: boolean }> = [];
  dash.holes.forEach((h, i) => {
    cols.push({ key: `h${h}`, w: CELL_W, label: String(h), par: dash.pars[i], get: r => r.cells[i] });
    if (split && h === 9) cols.push({ key: 'out', w: SUM_W, label: 'Out', par: dash.parOut, get: r => r.out, sum: true });
  });
  if (split) cols.push({ key: 'in', w: SUM_W, label: 'In', par: dash.parIn!, get: r => r.in, sum: true });
  cols.push({ key: 'tot', w: SUM_W, label: 'Tot', par: dash.parTotal, get: r => r.total || null, sum: true });
  const cell = (w: number, txt: string, opts: { bold?: boolean; tone?: string; bg?: string; small?: boolean } = {}) => (
    <View style={{ width: w, height: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: opts.bg }}>
      <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ fontSize: opts.small ? 11 : 13, fontFamily: opts.bold ? font.bold : font.medium, color: opts.tone ?? color.ink }}>{txt}</Text>
    </View>
  );
  return (
    <View testID="dashboard-grid" style={{ flexDirection: 'row', backgroundColor: color.surface, borderRadius: radius.card, borderWidth: 1, borderColor: color.hairline, overflow: 'hidden' }}>
      <View style={{ width: NAME_W, borderRightWidth: 1, borderRightColor: color.hairline }}>
        {cell(NAME_W, 'Hole', { bold: true })}
        {cell(NAME_W, 'Par', { tone: color.mutedText })}
        {dash.yards ? cell(NAME_W, 'Yards', { tone: color.mutedText }) : null}
        {dash.handicaps ? cell(NAME_W, 'Hcp', { tone: color.mutedText }) : null}
        {dash.rows.map(r => <View key={r.id}>{cell(NAME_W, r.short, { bold: true })}</View>)}
      </View>
      <ScrollView horizontal accessibilityLabel="Scorecard by hole">
        <View>
          <View style={{ flexDirection: 'row' }}>{cols.map(c => <View key={c.key}>{cell(c.w, c.label, { bold: true, bg: c.sum ? color.muted : undefined })}</View>)}</View>
          <View style={{ flexDirection: 'row' }}>{cols.map(c => <View key={c.key}>{cell(c.w, String(c.par), { tone: color.mutedText, bg: c.sum ? color.muted : undefined })}</View>)}</View>
          {dash.yards ? <View style={{ flexDirection: 'row' }}>{cols.map(c => <View key={c.key}>{cell(c.w, String(holeValue(c.key, dash.yards!) ?? ''), { tone: color.mutedText, bg: c.sum ? color.muted : undefined, small: true })}</View>)}</View> : null}
          {dash.handicaps ? <View style={{ flexDirection: 'row' }}>{cols.map(c => <View key={c.key}>{cell(c.w, c.sum ? '' : String(dash.handicaps![Number(c.key.slice(1)) - 1] ?? ''), { tone: color.mutedText, bg: c.sum ? color.muted : undefined, small: true })}</View>)}</View> : null}
          {dash.rows.map(r => (
            <View key={r.id} style={{ flexDirection: 'row' }}>
              {cols.map((c, i) => {
                const v = c.get(r);
                const diff = !c.sum && v != null ? v - c.par : 0;
                return <View key={c.key}>{cell(c.w, v == null ? '–' : String(v), {
                  bold: c.sum, bg: c.sum ? color.muted : undefined, tone: diff < 0 ? color.forest : diff > 0 && i >= 0 && diff >= 2 ? color.loss : color.ink,
                })}</View>;
              })}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
