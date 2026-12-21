// stub: replaced by scorecard agent
import { View } from 'react-native';
import { Text } from '../../ui/Text';

export function ScorecardScreen({ roundId }: { roundId: string }) {
  return <View style={{ flex: 1, padding: 40 }}><Text variant="title">Scorecard {roundId}</Text></View>;
}
