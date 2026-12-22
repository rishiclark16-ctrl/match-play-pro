import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../ui';
import { color, font, radius, touch } from '../../theme/tokens';
import { AppleButton } from './AppleButton';
import { SpokenRoundDemo } from './SpokenRoundDemo';
import type { AuthMode } from './model';

/**
 * The first screen a golfer sees (port of web AuthLanding): what MATCH does, shown
 * with a spoken round typing itself out. On iPhone, Continue with Apple is here.
 */
export function AuthLanding({ onOpen, onApple, appleBusy, error }: {
  onOpen: (mode: AuthMode) => void; onApple: () => void; appleBusy: boolean; error: string | null;
}) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  return (
    <View testID="auth-landing" style={styles.page}>
      <StatusBar style="light" />
      <ScrollView bounces={false} contentContainerStyle={[styles.scroll, { paddingTop: Math.max(insets.top, 20) + 4 }]}>
        <Text style={styles.wordmark} accessibilityLabel="MATCH">M<Text style={[styles.wordmark, { color: color.lime }]}>A</Text>TCH</Text>
        <View style={{ flex: 1, minHeight: 24 }} />
        <Text style={styles.headline} accessibilityRole="header">Say the game.{'\n'}<Text style={[styles.headline, { color: color.lime }]}>We keep score.</Text></Text>
        <Text style={styles.sub}>Nassau, skins, Wolf, Vegas and more. Scored live with your group and settled when you walk off 18.</Text>
        <SpokenRoundDemo />
      </ScrollView>

      <View style={[styles.actions, { paddingBottom: Math.max(insets.bottom, 8) }]}>
        {Platform.OS === 'ios' ? (
          <>
            <AppleButton onPress={onApple} disabled={appleBusy} />
            <Pressable testID="auth-open-signup" accessibilityRole="button" style={styles.outline} onPress={() => onOpen('signup')}>
              <Text style={styles.outlineText}>Sign up with email</Text>
            </Pressable>
          </>
        ) : (
          <Pressable testID="auth-open-signup" accessibilityRole="button" style={styles.solid} onPress={() => onOpen('signup')}>
            <Text style={styles.solidText}>Create account</Text>
          </Pressable>
        )}
        {error ? <Text testID="auth-error" accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
        <Pressable testID="auth-open-signin" accessibilityRole="button" accessibilityLabel="Already have an account? Sign in" style={styles.signin} onPress={() => onOpen('signin')}>
          <Text style={styles.quiet}>Already have an account? <Text style={[styles.quiet, styles.strong]}>Sign in</Text></Text>
        </Pressable>
        <View style={styles.legal}>
          <Text style={styles.fine}>By continuing you agree to our</Text>
          <LegalLink label="Terms" onPress={() => router.push('/terms-of-service')} />
          <Text style={styles.fine}>and</Text>
          <LegalLink label="Privacy Policy" onPress={() => router.push('/privacy-policy')} />
        </View>
      </View>
    </View>
  );
}

function LegalLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={label} style={styles.legalLink} onPress={onPress}>
      <Text style={[styles.fine, styles.underline]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.forest },
  scroll: { flexGrow: 1, paddingHorizontal: 24, paddingBottom: 8, gap: 12 },
  wordmark: { fontFamily: font.extrabold, fontSize: 22, lineHeight: 44, letterSpacing: -0.9, color: color.onForest },
  headline: { fontFamily: font.extrabold, fontSize: 38, lineHeight: 42, letterSpacing: -1.6, color: color.onForest },
  sub: { fontFamily: font.medium, fontSize: 16, lineHeight: 22, color: color.onForestMuted },
  actions: { paddingHorizontal: 20, paddingTop: 16, gap: 8 },
  solid: { height: 58, borderRadius: radius.cta, backgroundColor: color.surface, alignItems: 'center', justifyContent: 'center' },
  solidText: { fontFamily: font.bold, fontSize: 17, color: color.ink },
  outline: { height: 56, borderRadius: radius.cta, borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)', backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  outlineText: { fontFamily: font.semibold, fontSize: 16, color: color.onForest },
  signin: { minHeight: touch.min, alignItems: 'center', justifyContent: 'center' },
  quiet: { fontFamily: font.medium, fontSize: 15, color: color.onForestMuted },
  strong: { fontFamily: font.bold, color: color.onForest },
  error: { textAlign: 'center', fontFamily: font.semibold, fontSize: 13, color: color.onForest, backgroundColor: color.loss, borderRadius: 12, overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 8 },
  legal: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', columnGap: 4 },
  legalLink: { minHeight: touch.min, minWidth: touch.min, alignItems: 'center', justifyContent: 'center' },
  fine: { fontFamily: font.regular, fontSize: 12, color: color.onForestMuted },
  underline: { textDecorationLine: 'underline', color: color.onForest },
});
