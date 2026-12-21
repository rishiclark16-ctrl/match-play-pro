import { View } from 'react-native';
import { Text } from '../ui/Text';
import { EmptyState } from '../ui/EmptyState';

// Placeholder: the data/auth agent builds the real sign-in.
export default function SignIn() {
  return <View style={{ flex: 1 }}><EmptyState title="Sign in" body="Sign-in arrives with the data layer." /></View>;
}
