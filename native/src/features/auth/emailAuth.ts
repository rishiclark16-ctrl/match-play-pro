/** Email sign-in and sign-up, with errors a golfer can act on (@/lib/authErrors). */
import { friendlyAuthError } from '@/lib/authErrors';
import { supabase } from '../../supabase';
import { track } from '../../services/analytics';

export interface EmailAuthResult { error?: string; notice?: string }

export async function emailSignIn(email: string, password: string): Promise<EmailAuthResult> {
  try {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    return error ? { error: friendlyAuthError(error) } : {};
  } catch (e) { return { error: friendlyAuthError(e) }; }
}

export async function emailSignUp(email: string, password: string, fullName: string): Promise<EmailAuthResult> {
  try {
    const name = fullName.trim();
    const { data, error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(), password,
      options: { data: { full_name: name || undefined } },
    });
    if (error) return { error: friendlyAuthError(error) };
    // With email confirmation on, a taken address comes back as a user with no identities.
    if (!data.session && data.user && data.user.identities?.length === 0) return { error: 'Email already registered. Try signing in.' };
    track('user_signed_up', { method: 'email' });
    return data.session ? {} : { notice: 'Check your inbox to confirm your email, then sign in.' };
  } catch (e) { return { error: friendlyAuthError(e) }; }
}
