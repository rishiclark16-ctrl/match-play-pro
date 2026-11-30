/**
 * The Sentry SDK itself. Only ever loaded with a dynamic import from
 * `./sentry.ts`, after the first screen has painted, so its ~250 kB stays off
 * the launch path. Import from `@/lib/sentry`, never from here.
 *
 * Session Replay is not set up here: `./sentryReplay.ts` adds it later still.
 */
import {
  init,
  browserTracingIntegration,
  captureException,
  captureMessage,
  addBreadcrumb,
  setUser,
  setTag,
  startSpan,
} from '@sentry/react';

export { captureException, captureMessage, addBreadcrumb, setUser, setTag, startSpan };

export interface StartSentryOptions {
  dsn: string;
  production: boolean;
  release?: string;
  platform: string;
}

export function startSentry({ dsn, production, release, platform }: StartSentryOptions) {
  init({
    dsn,
    environment: production ? 'production' : 'development',
    release,

    // Performance monitoring
    tracesSampleRate: production ? 0.2 : 1.0,

    // Session replay — capture errored sessions at higher rate. The replay
    // integration itself is added after startup by sentryReplay.ts.
    replaysSessionSampleRate: production ? 0.01 : 0,
    replaysOnErrorSampleRate: production ? 0.5 : 0,

    // Filter out noisy errors
    ignoreErrors: [
      'Failed to fetch',
      'NetworkError',
      'Load failed',
      'AbortError',
      /^chrome-extension:/,
      /^moz-extension:/,
      // Capacitor bridge noise
      'clobberProtocol',
      'CapacitorCookies',
    ],

    // PII scrubbing + noise filtering
    beforeSend(event) {
      // Drop non-fatal edge function auth errors (stale session on app resume)
      const exValue = event.exception?.values?.[0]?.value ?? '';
      if (exValue.includes('Edge Function returned a non-2xx status code')) {
        return null;
      }

      if (event.message) {
        event.message = event.message.replace(
          /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
          '[EMAIL]'
        );
      }
      return event;
    },

    // Integrations — strip any auto-injected feedback widget
    integrations(defaults) {
      return [
        ...defaults.filter(i => !i.name.includes('Feedback')),
        browserTracingIntegration({
          enableInp: true,
        }),
      ];
    },

    // Global tags for filtering
    initialScope: {
      tags: {
        platform,
        app_version: release || 'unknown',
      },
    },
  });
}
