import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../data';
import { Text, Button } from '../../ui';
import { color, font, radius, space, touch } from '../../theme/tokens';

/** Email + password sign-in, plus Sign in with Apple on iPhone. Errors show under the form. */
export function SignInScreen() {
  const { signInWithPassword, signInWithApple } = useAuth();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'email' | 'apple' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;
    if (!email.trim() || !password) { setError('Enter your email and password.'); return; }
    setBusy('email'); setError(null);
    const res = await signInWithPassword(email, password);
    setBusy(null);
    if (res.error) setError(res.error);
  };
  const apple = async () => {
    if (busy) return;
    setBusy('apple'); setError(null);
    const res = await signInWithApple();
    setBusy(null);
    if (res.error && res.error !== 'Sign in cancelled') setError(res.error);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: color.ground }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.gutter, paddingTop: Math.max(insets.top, 20) + 32, paddingBottom: insets.bottom + 24, gap: 14 }}>
        <Text variant="title" accessibilityRole="header">Sign in to MATCH</Text>
        <Text variant="body" muted>Say the game. We keep score.</Text>
        <TextInput testID="auth-email" accessibilityLabel="Email" placeholder="Email" placeholderTextColor={color.mutedText}
          value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address"
          textContentType="emailAddress" autoComplete="email" returnKeyType="next" style={styles.input} />
        <TextInput testID="auth-password" accessibilityLabel="Password" placeholder="Password" placeholderTextColor={color.mutedText}
          value={password} onChangeText={setPassword} secureTextEntry textContentType="password" autoComplete="password"
          returnKeyType="go" onSubmitEditing={submit} style={styles.input} />
        {error ? <Text variant="body" tone={color.loss} accessibilityLiveRegion="polite" testID="auth-error">{error}</Text> : null}
        <View testID="auth-submit">
          <Button label="Sign in" onPress={submit} loading={busy === 'email'} disabled={busy !== null} />
        </View>
        {Platform.OS === 'ios' ? (
          <View testID="auth-apple">
            <Button label="Continue with Apple" variant="muted" onPress={apple} loading={busy === 'apple'} disabled={busy !== null} />
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: touch.min + 8, borderRadius: radius.button, borderWidth: 1, borderColor: color.hairline,
    backgroundColor: color.surface, paddingHorizontal: 16, fontFamily: font.medium, fontSize: 16, color: color.ink,
  },
});
