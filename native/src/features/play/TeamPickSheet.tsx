/** Pick partners for a 2v2 game on the review screen. Web: PlaySheets TeamSheet (keep in step). */
import { View } from 'react-native';
import { Card, Sheet, Text } from '../../ui';
import { teamPairings } from './playModel';

export function TeamPickSheet({ gameKey, players, onClose, onPick }: {
  gameKey: string | null; players: { key: string; name: string }[]; onClose: () => void; onPick: (key: string, teams: [string[], string[]]) => void;
}) {
  const options = teamPairings(players);
  return (
    <Sheet visible={!!gameKey && options.length > 0} onClose={onClose} title="Pick the teams">
      <Text muted>Who is {players[0]?.name.split(' ')[0]}’s partner?</Text>
      <View style={{ gap: 8 }}>
        {options.map((o, i) => (
          <Card key={o.label} testID={`play-team-option-${i}`} accessibilityLabel={`${o.label} ${o.sub}`} onPress={() => gameKey && onPick(gameKey, o.teams)}>
            <Text>{o.label}</Text>
            <Text variant="caption" muted>{o.sub}</Text>
          </Card>
        ))}
      </View>
    </Sheet>
  );
}
