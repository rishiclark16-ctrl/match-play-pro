import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Button, Text } from '../../ui';
import { color, font, radius, space, touch } from '../../theme/tokens';
import { AppleButton } from './AppleButton';
import { emailSignIn, emailSignUp } from './emailAuth';
import { createAuthLimiter } from './rateLimit';
import { passwordRequirements, passwordStrength, validateAuth, type AuthErrors, type AuthMode } from './model';

const limiter = createAuthLimiter(AsyncStorage);

/** Email sign-up / sign-in (web Auth form sheet). */
export function EmailForm({ mode, onMode, onClose, onApple, appleBusy, appleError }: {
  mode: AuthMode; onMode: (m: AuthMode) => void; onClose: () => void;
  onApple: () => void; appleBusy: boolean; appleError: string | null;
}) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<AuthErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const emailRef = useRef<TextInputRef>(null);
  const passwordRef = useRef<TextInputRef>(null);
  const signup = mode === 'signup';

  const submit = async () => {
    if (busy) return;
    const found = validateAuth(mode, { fullName, email, password });
    setErrors(found); setFormError(null); setNotice(null);
    if (Object.keys(found).length) return;
    setBusy(true);
    const limited = await limiter.check(signup ? 'sign up' : 'sign in');
    if (limited) { setBusy(false); setFormError(limited); return; }
    const res = signup ? await emailSignUp(email, password, fullName) : await emailSignIn(email, password);
    // On success the gate moves on; on anything else say why.
    setBusy(false);
    setFormError(res.error ?? null);
    setNotice(res.notice ?? null);
  };
  const switchMode = () => { setErrors({}); setFormError(null); setNotice(null); onMode(signup ? 'signin' : 'signup'); };
  const error = formError ?? appleError;
  const strength = passwordStrength(password);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: color.ground }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.gutter, paddingTop: Math.max(insets.top, 20) + 4, paddingBottom: insets.bottom + 24, gap: 12 }}>
        <Pressable testID="auth-back" accessibilityRole="button" accessibilityLabel="Back" style={styles.back} onPress={onClose}>
          <Text style={{ fontSize: 26, lineHeight: 30, color: color.forest }}>‹</Text>
        </Pressable>
        <Text variant="title" accessibilityRole="header">{signup ? 'Create account' : 'Welcome back'}</Text>
        <Text variant="body" muted>{signup ? 'Join thousands of golfers on MATCH' : 'Sign in to your MATCH account'}</Text>
        <AppleButton dark onPress={onApple} disabled={appleBusy || busy} />
        {Platform.OS === 'ios' ? <Text variant="label" style={{ textAlign: 'center' }}>or use email</Text> : null}

        {signup ? (
          <Field testID="auth-name" label="Full name" placeholder="John Smith" value={fullName} onChangeText={setFullName} error={errors.fullName}
            autoCapitalize="words" textContentType="name" autoComplete="name" returnKeyType="next" onSubmitEditing={() => emailRef.current?.focus()} />
        ) : null}
        <Field inputRef={emailRef} testID="auth-email" label="Email" placeholder="you@example.com" value={email} onChangeText={setEmail} error={errors.email}
          autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="emailAddress" autoComplete="email"
          returnKeyType="next" onSubmitEditing={() => passwordRef.current?.focus()} />
        <Field inputRef={passwordRef} testID="auth-password" label="Password" placeholder="••••••••" value={password} onChangeText={setPassword} error={errors.password}
          secureTextEntry={!show} autoCapitalize="none" autoCorrect={false}
          textContentType={signup ? 'newPassword' : 'password'} autoComplete={signup ? 'new-password' : 'password'}
          returnKeyType="go" onSubmitEditing={submit}
          suffix={
            <Pressable accessibilityRole="button" accessibilityLabel={show ? 'Hide password' : 'Show password'} style={styles.show} onPress={() => setShow(s => !s)}>
              <Text variant="label" tone={color.forest}>{show ? 'Hide' : 'Show'}</Text>
            </Pressable>
          } />

        {signup && password.length > 0 ? (
          <Text variant="caption" muted>
            {strength.label} · {passwordRequirements(password).map(r => `${r.met ? '✓' : '○'} ${r.label}`).join('   ')}
          </Text>
        ) : null}
        {error ? <Text testID="auth-error" variant="body" tone={color.loss} accessibilityLiveRegion="polite">{error}</Text> : null}
        {notice ? <Text testID="auth-notice" variant="body" accessibilityLiveRegion="polite">{notice}</Text> : null}
        <View testID="auth-submit">
          <Button label={signup ? 'Create account' : 'Sign in'} onPress={submit} loading={busy} disabled={appleBusy} />
        </View>
        <Pressable testID="auth-switch" accessibilityRole="button" style={styles.center} onPress={switchMode}>
          <Text variant="body" muted>{signup ? 'Already have an account? ' : "Don't have an account? "}<Text variant="body" tone={color.forest}>{signup ? 'Sign in' : 'Sign up'}</Text></Text>
        </Pressable>
        <View style={styles.legal}>
          <Pressable accessibilityRole="link" style={styles.center} onPress={() => router.push('/terms-of-service')}>
            <Text variant="caption" style={styles.under}>Terms</Text>
          </Pressable>
          <Pressable accessibilityRole="link" style={styles.center} onPress={() => router.push('/privacy-policy')}>
            <Text variant="caption" style={styles.under}>Privacy Policy</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

type TextInputRef = React.ComponentRef<typeof TextInput>;

function Field({ label, error, testID, suffix, inputRef, ...rest }: TextInputProps & { label: string; error?: string; testID: string; suffix?: React.ReactNode; inputRef?: React.Ref<TextInputRef> }) {
  return (
    <View style={{ gap: 4 }}>
      <View style={[styles.field, error ? { borderColor: color.loss } : null]}>
        <TextInput ref={inputRef} testID={testID} accessibilityLabel={label} placeholderTextColor={color.mutedText} style={styles.input} {...rest} />
        {suffix}
      </View>
      {error ? <Text variant="caption" tone={color.loss}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  back: { width: touch.min, height: touch.min, justifyContent: 'center', marginLeft: -4 },
  field: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: color.hairline, borderRadius: radius.button, backgroundColor: color.surface },
  input: { flex: 1, minHeight: touch.min + 8, paddingHorizontal: 16, fontFamily: font.medium, fontSize: 16, color: color.ink },
  show: { minWidth: touch.min + 8, minHeight: touch.min, alignItems: 'center', justifyContent: 'center' },
  center: { minHeight: touch.min, minWidth: touch.min, alignItems: 'center', justifyContent: 'center' },
  legal: { flexDirection: 'row', justifyContent: 'center', gap: 16 },
  under: { textDecorationLine: 'underline' },
});
