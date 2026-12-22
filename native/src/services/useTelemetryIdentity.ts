/** The one place that tells analytics and error tracking who is signed in. */
import { useEffect } from 'react';
import { identify } from './analytics';
import { setSentryUser } from './sentry';

export function useTelemetryIdentity(userId: string | null) {
  useEffect(() => {
    identify(userId);
    setSentryUser(userId);
  }, [userId]);
}
