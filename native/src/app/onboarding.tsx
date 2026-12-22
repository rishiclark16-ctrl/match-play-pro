import { Stack } from 'expo-router';
import { OnboardingScreen } from '../features/onboarding/OnboardingScreen';

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <OnboardingScreen />
    </>
  );
}
