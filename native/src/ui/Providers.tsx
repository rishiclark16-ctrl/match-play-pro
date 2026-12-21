import type { ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StyleSheet } from 'react-native';

/** App-wide providers. */
export function Providers({ children }: { children: ReactNode }) {
  // TODO(data agent): wrap children in <AuthProvider> (and QueryClient if used) here.
  return (
    <GestureHandlerRootView style={styles.fill}>
      <SafeAreaProvider>{children}</SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
const styles = StyleSheet.create({ fill: { flex: 1 } });
