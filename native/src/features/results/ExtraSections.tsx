/** Notices, ghost pot, house game, custom rules and junk bets (web RoundExtras). */
import { Share, View } from 'react-native';
import { color } from '../../theme/tokens';
import { Button, Card, Money, Text } from '../../ui';
import { buildHouseGameShareText } from './engineBits';
import type { Extras, Transfer } from './extras';
import { dollars } from './model';

const first = (name: string) => name.split(' ')[0];
const row = { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44, gap: 8 } as const;

export function Notices({ notices }: { notices: Extras['notices'] }) {
  return (
    <>
      {notices.map(n => (
        <Card key={n.title}>
          <Text>{n.title}</Text>
          <Text variant="caption" muted>{n.body}</Text>
        </Card>
      ))}
    </>
  );
}

function TransferRow({ t, to }: { t: Transfer; to?: string }) {
  return (
    <View accessible style={row}>
      <Text style={{ flexShrink: 1 }}>{`${first(t.from)} pays ${to ?? first(t.to)}`}</Text>
      <Text tone={color.forest} style={{ fontVariant: ['tabular-nums'] }}>{dollars(t.amount)}</Text>
    </View>
  );
}

export function GhostPot({ entries, total }: { entries: Transfer[]; total: number }) {
  if (total <= 0.004) return null;
  return (
    <Card>
      <Text variant="label" accessibilityRole="header">{`Ghost pot · ${dollars(total)}`}</Text>
      {entries.map(t => <TransferRow key={`${t.from}-${t.to}`} t={t} to="the pot" />)}
      <Text variant="caption" muted>Settled outside the round.</Text>
    </Card>
  );
}

export function HouseGame({ extras, courseName, date }: { extras: Extras; courseName: string; date: Date | string }) {
  if (!extras.houseGame.length) return null;
  const share = () => {
    const message = buildHouseGameShareText({ courseName, date, standings: extras.houseStandings, junkSummary: extras.junkSummary });
    Share.share({ message }).catch(() => {});
  };
  return (
    <Card>
      <Text variant="label" accessibilityRole="header">House game</Text>
      {extras.houseGame.map(t => <TransferRow key={`${t.from}-${t.to}`} t={t} />)}
      <Button label="Share house game results" variant="muted" onPress={share} style={{ marginTop: 8 }} />
    </Card>
  );
}

export function CustomRules({ rules }: { rules: Extras['customRules'] }) {
  if (!rules.length) return null;
  return (
    <Card>
      <Text variant="label" accessibilityRole="header">Custom rules · settle by hand</Text>
      {rules.map(r => (
        <View key={r.id} accessible style={row}>
          <View style={{ flex: 1 }}>
            <Text>{r.label}</Text>
            {r.description ? <Text variant="caption" muted>{r.description}</Text> : null}
          </View>
          {r.value != null && <Text>{`$${r.value}`}</Text>}
        </View>
      ))}
    </Card>
  );
}

export function JunkBets({ extras }: { extras: Extras }) {
  if (!extras.junk.length) return null;
  return (
    <Card>
      <Text variant="label" accessibilityRole="header">{`Junk bets · ${extras.junk.length} logged`}</Text>
      {extras.junk.map(b => (
        <View key={b.id} accessible style={row}>
          <View style={{ flex: 1 }}>
            <Text>{`${b.icon} ${b.label} · Hole ${b.hole}`}</Text>
            {b.winner ? <Text variant="caption" muted>{first(b.winner)}</Text> : null}
          </View>
          <Text tone={color.forest}>{`+$${b.stakes}`}</Text>
        </View>
      ))}
      {extras.junkSummary.map(e => (
        <View key={e.id} accessible style={row}>
          <Text muted>{first(e.name)}</Text>
          {e.net === 0 ? <Text muted>Even</Text> : <Money amount={e.net} />}
        </View>
      ))}
    </Card>
  );
}
