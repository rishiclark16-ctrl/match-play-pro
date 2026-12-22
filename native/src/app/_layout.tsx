import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts, Sora_400Regular, Sora_500Medium, Sora_600SemiBold, Sora_700Bold, Sora_800ExtraBold } from '@expo-google-fonts/sora';
import { Providers } from '../ui/Providers';
import { LoadingState } from '../ui/LoadingState';
import { color } from '../theme/tokens';
import { PendingJoinResume } from '../features/join';
import { AuthGate } from '../features/auth/AuthGate';
import { initSentry, wrapRoot } from '../services/sentry';
import { initAnalytics } from '../services/analytics';

export { ErrorBoundary } from '../ui/ErrorBoundary';

// Before anything renders, so launch crashes are reported.
initSentry();
initAnalytics();

function RootLayout() {
  const [loaded, error] = useFonts({ Sora_400Regular, Sora_500Medium, Sora_600SemiBold, Sora_700Bold, Sora_800ExtraBold });
  if (!loaded && !error) return <LoadingState />;
  return (
    <Providers>
      <StatusBar style="dark" />
      <AuthGate>
        <PendingJoinResume />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.ground } }} />
      </AuthGate>
    </Providers>
  );
}

export default wrapRoot(RootLayout);
