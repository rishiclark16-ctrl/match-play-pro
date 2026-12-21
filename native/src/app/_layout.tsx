import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts, Sora_400Regular, Sora_500Medium, Sora_600SemiBold, Sora_700Bold, Sora_800ExtraBold } from '@expo-google-fonts/sora';
import { Providers } from '../ui/Providers';
import { LoadingState } from '../ui/LoadingState';
import { color } from '../theme/tokens';
import { AuthGate } from '../features/auth/AuthGate';

export default function RootLayout() {
  const [loaded, error] = useFonts({ Sora_400Regular, Sora_500Medium, Sora_600SemiBold, Sora_700Bold, Sora_800ExtraBold });
  if (!loaded && !error) return <LoadingState />;
  return (
    <Providers>
      <StatusBar style="dark" />
      <AuthGate>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.ground } }} />
      </AuthGate>
    </Providers>
  );
}
