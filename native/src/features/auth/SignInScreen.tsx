import { useState } from 'react';
import { useAuth } from '../../data';
import { AuthLanding } from './AuthLanding';
import { EmailForm } from './EmailForm';
import type { AuthMode } from './model';

/** The signed-out screen: the landing, and the email form it opens. AuthGate moves on once signed in. */
export function SignInScreen() {
  const { signInWithApple } = useAuth();
  const [mode, setMode] = useState<AuthMode | null>(null);
  const [appleBusy, setAppleBusy] = useState(false);
  const [appleError, setAppleError] = useState<string | null>(null);

  const apple = async () => {
    if (appleBusy) return;
    setAppleBusy(true); setAppleError(null);
    const res = await signInWithApple();
    setAppleBusy(false);
    if (res.error && res.error !== 'Sign in cancelled') setAppleError(res.error);
  };
  const open = (m: AuthMode | null) => { setAppleError(null); setMode(m); };

  return mode
    ? <EmailForm mode={mode} onMode={open} onClose={() => open(null)} onApple={apple} appleBusy={appleBusy} appleError={appleError} />
    : <AuthLanding onOpen={open} onApple={apple} appleBusy={appleBusy} error={appleError} />;
}
