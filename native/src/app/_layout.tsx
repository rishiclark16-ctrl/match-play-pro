import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts, Sora_400Regular, Sora_500Medium, Sora_600SemiBold, Sora_700Bold, Sora_800ExtraBold } from '@expo-google-fonts/sora';
import { Providers } from '../ui/Providers';
import { LoadingState } from '../ui/LoadingState';
import { color } from '../theme/tokens';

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

/** Placeholder: will redirect signed-out users to /sign-in using useAuth from the data layer. */
function AuthGate({ children }: { children: React.ReactNode }) {
  // TODO(data agent): const { user, loading } = useAuth(); redirect to /sign-in when !user.
  return <>{children}</>;
}
