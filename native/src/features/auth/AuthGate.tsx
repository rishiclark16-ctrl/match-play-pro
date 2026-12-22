import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { usePathname, useRouter } from 'expo-router';
import { useAuth } from '../../data';
import { LoadingState } from '../../ui';
import { useOnboardingNeeded } from '../onboarding/useOnboardingNeeded';
import { gateRedirect, isPublicRoute } from './publicRoutes';

/**
 * Signed out → /sign-in (except public routes); signed in on /sign-in → home;
 * a golfer who has never finished onboarding → /onboarding.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const { status, userId } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const needsOnboarding = useOnboardingNeeded(userId);
  const target = gateRedirect({ status, pathname, needsOnboarding });

  useEffect(() => {
    if (target) router.replace(target);
  }, [target, router]);

  if (status === 'loading' && !isPublicRoute(pathname)) return <LoadingState />;
  return <>{children}</>;
}
