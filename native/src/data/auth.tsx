/**
 * Auth for the native app: email/password and Sign in with Apple, mirroring
 * src/hooks/useAuth.tsx. Launch carries on with the saved session after 6 s even
 * if the backend doesn't answer (a paused backend once failed App Review).
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { supabase } from '../supabase';
import type { AuthState } from './contracts';
import { LAUNCH_GRACE_MS, authErrorMessage } from './authTimeout';
import { isNewSignUp, track } from '../services/analytics';

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthState['status']>('loading');
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    let settled = false;
    const settle = (id: string | null) => { settled = true; setUserId(id); setStatus(id ? 'signed_in' : 'signed_out'); };
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => settle(session?.user?.id ?? null));
    supabase.auth.getSession().then(({ data }) => settle(data.session?.user?.id ?? null)).catch(() => {});
    // No answer in time: fall back to the session stored on the phone without a network round trip.
    const t = setTimeout(async () => {
      if (settled) return;
      try {
        const raw = await readStoredSession();
        settle(raw);
      } catch { settle(null); }
    }, LAUNCH_GRACE_MS);
    return () => { clearTimeout(t); sub.subscription.unsubscribe(); };
  }, []);

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
      return { error: error ? authErrorMessage(error) : null };
    } catch (e) { return { error: authErrorMessage(e) }; }
  }, []);

  const signInWithApple = useCallback(async () => {
    if (Platform.OS !== 'ios' || !(await AppleAuthentication.isAvailableAsync())) {
      return { error: 'Sign in with Apple is only available on iPhone.' };
    }
    try {
      const rawNonce = Crypto.randomUUID() + Crypto.randomUUID();
      const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
      const cred = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
        nonce: hashedNonce,
      });
      if (!cred.identityToken) return { error: 'No identity token received from Apple.' };
      // Supabase wants the raw nonce; it hashes it to compare with Apple's token.
      const { data, error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: cred.identityToken, nonce: rawNonce });
      if (error) return { error: authErrorMessage(error) };
      if (isNewSignUp(data.user)) track('user_signed_up', { method: 'apple' });
      // Apple gives the name only in the native credential, so the profile row was
      // created without one. Fill it (only where empty) so friends can find them.
      const fullName = [cred.fullName?.givenName, cred.fullName?.familyName].filter(Boolean).join(' ').trim();
      if (fullName) {
        await supabase.auth.updateUser({ data: { full_name: fullName } }).catch(() => {});
        if (data.user?.id) {
          await supabase.from('profiles').update({ full_name: fullName }).eq('id', data.user.id).is('full_name', null);
        }
      }
      return { error: null };
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (code === 'ERR_REQUEST_CANCELED') return { error: 'Sign in cancelled' };
      return { error: authErrorMessage(e) };
    }
  }, []);

  const signOut = useCallback(async () => { await supabase.auth.signOut().catch(() => {}); }, []);

  const value = useMemo<AuthState>(() => ({ status, userId, signInWithPassword, signInWithApple, signOut }),
    [status, userId, signInWithPassword, signInWithApple, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** Reads the user id from the session supabase-js saved in AsyncStorage. */
async function readStoredSession(): Promise<string | null> {
  const AsyncStorage = (await import('@react-native-async-storage/async-storage')).default;
  const keys = await AsyncStorage.getAllKeys();
  const key = keys.find(k => k.startsWith('sb-') && k.endsWith('-auth-token'));
  if (!key) return null;
  const parsed = JSON.parse((await AsyncStorage.getItem(key)) ?? 'null');
  return parsed?.user?.id ?? null;
}
