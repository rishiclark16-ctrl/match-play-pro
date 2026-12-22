import type { ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StyleSheet } from 'react-native';
import { AuthProvider, useAuth } from '../data';
import { usePushNotifications } from '../features/push';
import { useWatchPairing } from '../watch/useWatchPairing';
import { SubscriptionProvider } from '../features/subscription';
import { useTelemetryIdentity } from '../services/useTelemetryIdentity';
import { OfflineBanner } from './OfflineBanner';
import { useQueueFlusher } from '../data/useQueueFlusher';

/** App-wide providers. */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <GestureHandlerRootView style={styles.fill}>
      <SafeAreaProvider><AuthProvider><SubscriptionProvider><PushBridge />{children}<OfflineBanner /></SubscriptionProvider></AuthProvider></SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
/** Registers taps and refreshes this phone's push token for the signed-in user. */
function PushBridge() {
  const { userId } = useAuth();
  usePushNotifications(userId);
  useTelemetryIdentity(userId);
  useWatchPairing();
  useQueueFlusher();
  return null;
}
const styles = StyleSheet.create({ fill: { flex: 1 } });
