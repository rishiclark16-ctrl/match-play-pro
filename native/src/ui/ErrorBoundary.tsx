/** Expo Router's route error boundary: reports the crash to Sentry and offers a retry. */
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { captureException } from '../services/sentry';
import { Button } from './Button';
import { Text } from './Text';
import { color, space } from '../theme/tokens';

export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => { captureException(error, { boundary: 'route' }); }, [error]);
  return (
    <View style={styles.root}>
      <Text variant="title">Something went wrong</Text>
      <Text muted>Your saved scores are safe.</Text>
      <Button label="Try again" variant="forest" onPress={() => { retry(); }} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'center', gap: space.section, padding: space.gutter, backgroundColor: color.ground },
});
