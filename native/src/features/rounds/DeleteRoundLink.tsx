/** "Delete" under a round card; asks first. Kept outside the card so a tap on the card never lands on it. */
import { Pressable } from 'react-native';
import { Text } from '../../ui';
import { color, touch } from '../../theme/tokens';
import { confirmDeleteRound } from './deleteRound';

export function DeleteRoundLink({ roundId, userId, courseName, testID }: { roundId: string; userId: string; courseName: string; testID: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={`Delete ${courseName}`}
      onPress={() => confirmDeleteRound(roundId, userId, courseName, () => {})}
      style={{ alignSelf: 'flex-end', minHeight: touch.min, minWidth: touch.min, justifyContent: 'center', alignItems: 'flex-end' }}>
      <Text variant="label" tone={color.loss}>Delete</Text>
    </Pressable>
  );
}
