import { ActivityIndicator, View } from 'react-native';
import { color } from '../theme/tokens';

export function LoadingState() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: color.ground }} accessibilityRole="progressbar" accessibilityLabel="Loading">
      <ActivityIndicator color={color.forest} />
    </View>
  );
}
