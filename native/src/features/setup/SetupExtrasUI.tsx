/**
 * Extra setup controls: nine choice, handicap mode + mixed tees (players step),
 * best-ball teams, net/gross, Wolf blind multiplier (games step).
 * Web: PlayersStep / FormatStep sections (keep in step).
 */
import { TextInput, View } from 'react-native';
import { Card, Chip, Text } from '../../ui';
import { color, font, radius, touch } from '../../theme/tokens';
import type { CourseTee } from '@/lib/roundPlan/buildDraft';
import { bestBallTeams, playingHandicapFor, type SetupExtras } from './setupExtras';
import type { SetupState } from './setupModel';

type Props = { s: SetupState; x: SetupExtras; set: (fn: (x: SetupExtras) => SetupExtras) => void };

const row = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } as const;
const input = { minHeight: touch.min, minWidth: 64, textAlign: 'center', borderRadius: radius.button, borderWidth: 1, borderColor: color.hairline, backgroundColor: color.surface, fontFamily: font.medium, fontSize: 16, color: color.ink } as const;

function teesOf(s: SetupState): CourseTee[] {
  return s.course?.tees?.male?.length ? s.course.tees.male : s.course?.tees?.female ?? [];
}

/** Course step, 9 holes on an 18-hole card: front or back. */
export function NineChoice({ s, x, set }: Props) {
  if (s.holes !== 9 || (s.tee?.holes?.length ?? 18) < 18) return null;
  return (
    <View style={{ gap: 8 }}>
      <Text variant="label" accessibilityRole="header">Which nine?</Text>
      <View style={row}>
        {(['front', 'back'] as const).map(n => (
          <View key={n} testID={`setup-nine-${n}`}><Chip label={n === 'front' ? 'Front 9' : 'Back 9'} active={x.nine === n} onPress={() => set(v => ({ ...v, nine: n }))} /></View>
        ))}
      </View>
    </View>
  );
}

/** Players step: handicap mode, mixed tees, per-player playing handicap / strokes / tee. */
export function PlayerHandicaps({ s, x, set }: Props) {
  const tees = teesOf(s);
  return (
    <Card testID="setup-handicaps">
      <View style={{ gap: 8 }}>
        <Text variant="label" accessibilityRole="header">Handicaps</Text>
        <View style={row}>
          <View testID="setup-hcp-auto"><Chip label="From the course" active={x.handicapMode === 'auto'} onPress={() => set(v => ({ ...v, handicapMode: 'auto' }))} /></View>
          <View testID="setup-hcp-manual"><Chip label="Strokes by hand" active={x.handicapMode === 'manual'} onPress={() => set(v => ({ ...v, handicapMode: 'manual' }))} /></View>
          {tees.length > 1 ? <View testID="setup-mixed-tees"><Chip label="Mixed tees" active={x.mixedTees} onPress={() => set(v => ({ ...v, mixedTees: !v.mixedTees }))} /></View> : null}
        </View>
        {s.players.map((p, i) => {
          const teeName = x.playerTee[p.key] ?? s.tee?.tee_name;
          const tee = x.mixedTees ? tees.find(t => t.tee_name === teeName) ?? s.tee : s.tee;
          const ph = playingHandicapFor(p.handicap, tee, s.holes);
          return (
            <View key={p.key} testID={`setup-hcp-row-${i}`} style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ flex: 1 }}>{p.name}</Text>
                {x.handicapMode === 'manual' ? (
                  <TextInput testID={`setup-strokes-${i}`} accessibilityLabel={`${p.name} strokes`} keyboardType="number-pad" style={input}
                    value={String(x.manualStrokes[p.key] ?? 0)}
                    onChangeText={t => { const n = Number(t.replace(/[^0-9-]/g, '')); if (Number.isFinite(n)) set(v => ({ ...v, manualStrokes: { ...v.manualStrokes, [p.key]: n } })); }} />
                ) : <Text variant="caption" muted>{ph == null ? 'No handicap' : `Plays off ${ph}`}</Text>}
              </View>
              {x.mixedTees ? (
                <View style={row}>
                  {tees.map(t => <Chip key={t.tee_name} label={t.tee_name} accessibilityLabel={`${p.name}, ${t.tee_name} tees`} active={teeName === t.tee_name} onPress={() => set(v => ({ ...v, playerTee: { ...v.playerTee, [p.key]: t.tee_name } }))} />)}
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
    </Card>
  );
}

/** Games step: best-ball teams (when on). */
export function BestBallTeams({ s, x, set }: Props) {
  if (!s.games.bestball.on || s.players.length < 2) return null;
  const [a] = bestBallTeams(s.players, x.bestBallTeam);
  return (
    <Card testID="setup-bestball-teams">
      <View style={{ gap: 8 }}>
        <Text variant="label" accessibilityRole="header">Best ball teams</Text>
        <Text variant="caption" muted>Tap a player to switch teams</Text>
        {s.players.map((p, i) => {
          const team = a.playerIds.includes(p.key) ? 'A' : 'B';
          return (
            <View key={p.key} testID={`setup-bb-player-${i}`}>
              <Chip label={`${p.name} · Team ${team}`} accessibilityLabel={`${p.name}, Team ${team}. Switch team`} active={team === 'A'} onPress={() => set(v => ({ ...v, bestBallTeam: { ...v.bestBallTeam, [p.key]: team === 'A' ? 'B' : 'A' } }))} />
            </View>
          );
        })}
      </View>
    </Card>
  );
}

/** Games step: net or gross for every game, Wolf blind multiplier. */
export function GameOptions({ s, x, set }: Props) {
  return (
    <Card testID="setup-game-options">
      <View style={{ gap: 8 }}>
        <Text variant="label" accessibilityRole="header">Scoring</Text>
        <View style={row}>
          <View testID="setup-net"><Chip label="Net (with handicaps)" active={x.net} onPress={() => set(v => ({ ...v, net: true }))} /></View>
          <View testID="setup-gross"><Chip label="Gross" active={!x.net} onPress={() => set(v => ({ ...v, net: false }))} /></View>
        </View>
        {s.games.wolf.on ? (
          <>
            <Text variant="label" accessibilityRole="header">Blind wolf pays</Text>
            <View style={row}>
              {([2, 3] as const).map(m => <View key={m} testID={`setup-blind-${m}`}><Chip label={`${m}×`} active={x.blindWolfMultiplier === m} onPress={() => set(v => ({ ...v, blindWolfMultiplier: m }))} /></View>)}
            </View>
          </>
        ) : null}
      </View>
    </Card>
  );
}
