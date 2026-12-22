import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { usePathname, useRouter } from 'expo-router';
import { useAuth } from '../../data';
import { LoadingState } from '../../ui';
import { isPublicRoute } from './publicRoutes';

/** Signed out → /sign-in (except public dev routes); signed in on /sign-in → home. */
export function AuthGate({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const isPublic = isPublicRoute(pathname);
  const onSignIn = pathname === '/sign-in';

  useEffect(() => {
    if (status === 'signed_out' && !isPublic && !onSignIn) router.replace('/sign-in');
    else if (status === 'signed_in' && onSignIn) router.replace('/');
  }, [status, isPublic, onSignIn, router]);

  if (status === 'loading' && !isPublic) return <LoadingState />;
  return <>{children}</>;
}
