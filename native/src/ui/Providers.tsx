import type { ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StyleSheet } from 'react-native';
import { AuthProvider } from '../data';

/** App-wide providers. */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <GestureHandlerRootView style={styles.fill}>
      <SafeAreaProvider><AuthProvider>{children}</AuthProvider></SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
const styles = StyleSheet.create({ fill: { flex: 1 } });
