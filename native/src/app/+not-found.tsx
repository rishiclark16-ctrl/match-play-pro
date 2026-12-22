/** Branded 404, same copy as src/pages/NotFound.tsx. */
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, HeroCard, Text } from '../ui';
import { color, font, space, touch } from '../theme/tokens';

export default function NotFound() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View testID="not-found-screen" style={{ flex: 1, justifyContent: 'center', backgroundColor: color.ground,
      paddingHorizontal: space.gutter, paddingTop: insets.top, paddingBottom: insets.bottom + 24, gap: space.row }}>
      <HeroCard>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text variant="label" tone={color.onForestMuted}>Hole not found</Text>
          <Text variant="title">⛳</Text>
        </View>
        <Text accessibilityLabel="404" style={{ fontFamily: font.extrabold, fontSize: 64, lineHeight: 72, color: color.onForest }}>
          4<Text style={{ fontFamily: font.extrabold, fontSize: 64, lineHeight: 72, color: color.lime }}>0</Text>4
        </Text>
        <Text variant="title" tone={color.onForest} accessibilityRole="header">Lost in the rough</Text>
        <Text variant="caption" tone={color.onForestMuted}>
          We couldn't find the page you're looking for. Let's get you back on the fairway.
        </Text>
      </HeroCard>
      <Button testID="not-found-home" label="Back to Home" onPress={() => router.replace('/')} />
      <Pressable accessibilityRole="button" accessibilityLabel="Go Back"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        style={{ minHeight: touch.min, alignItems: 'center', justifyContent: 'center' }}>
        <Text variant="label" muted>Go Back</Text>
      </Pressable>
    </View>
  );
}
