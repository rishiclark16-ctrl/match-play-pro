import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { friendlyAuthError } from '@/lib/authErrors';
import { hapticLight, hapticSuccess, hapticError } from '@/lib/haptics';

/** "Continue with Apple": signs in, goes home, and explains a failure in words. */
export function useAppleSignIn() {
  const navigate = useNavigate();
  const { signInWithApple } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signIn = async () => {
    hapticLight();
    setLoading(true);
    setError(null);
    try {
      const { error: err } = await signInWithApple();
      if (err && err.message !== 'Sign in cancelled') {
        setError(friendlyAuthError(err));
        hapticError();
      } else if (!err) {
        hapticSuccess();
        navigate('/', { replace: true });
      }
    } catch (err) {
      setError(friendlyAuthError(err));
      hapticError();
    } finally {
      setLoading(false);
    }
  };

  return { signIn, loading, error, clearError: () => setError(null) };
}
