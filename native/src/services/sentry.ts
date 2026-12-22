/**
 * Error tracking for the native app, mirroring src/lib/sentry.ts.
 * The DSN comes from EXPO_PUBLIC_SENTRY_DSN; without it every call is a no-op.
 * The SDK is required lazily, so tests (bun) never load native modules.
 */
import type { ComponentType } from 'react';

export interface SentrySdk {
  init(options: Record<string, unknown>): void;
  captureException(error: unknown, context?: { extra?: Record<string, unknown> }): void;
  captureMessage(message: string, level?: 'info' | 'warning' | 'error'): void;
  addBreadcrumb(crumb: { category: string; message: string; data?: Record<string, unknown>; level?: 'info' }): void;
  setUser(user: { id: string } | null): void;
  wrap<P extends Record<string, unknown>>(component: ComponentType<P>): ComponentType<P>;
}

const EMAIL = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

type ScrubbableEvent = { message?: string; exception?: { values?: { value?: string }[] } };

/** Same PII and noise filtering as the web app's beforeSend. */
export function scrubEvent<E extends ScrubbableEvent>(event: E): E | null {
  const first = event.exception?.values?.[0]?.value ?? '';
  // Non-fatal stale-session error on app resume.
  if (first.includes('Edge Function returned a non-2xx status code')) return null;
  if (event.message) event.message = event.message.replace(EMAIL, '[EMAIL]');
  for (const v of event.exception?.values ?? []) {
    if (v.value) v.value = v.value.replace(EMAIL, '[EMAIL]');
  }
  return event;
}

let sdk: SentrySdk | null = null;

export function initSentry(
  dsn: string | undefined = process.env.EXPO_PUBLIC_SENTRY_DSN,
  load: () => SentrySdk = () => require('@sentry/react-native'),
  production: boolean = !(typeof __DEV__ !== 'undefined' && __DEV__),
): boolean {
  if (sdk) return true;
  if (!dsn) return false;
  try {
    const s = load();
    s.init({
      dsn,
      environment: production ? 'production' : 'development',
      tracesSampleRate: production ? 0.2 : 1.0,
      sendDefaultPii: false,
      ignoreErrors: ['Failed to fetch', 'NetworkError', 'Network request failed', 'Load failed', 'AbortError'],
      beforeSend: scrubEvent,
      initialScope: { tags: { app_type: 'react-native' } },
    });
    sdk = s;
  } catch {
    // Error tracking must never stop the app starting.
    return false;
  }
  return true;
}

export function captureException(error: unknown, extra?: Record<string, unknown>) {
  sdk?.captureException(error, { extra });
}

export function captureMessage(message: string, level: 'info' | 'warning' | 'error' = 'info') {
  sdk?.captureMessage(message, level);
}

export function addBreadcrumb(category: string, message: string, data?: Record<string, unknown>) {
  sdk?.addBreadcrumb({ category, message, data, level: 'info' });
}

/** Id only: no email or name leaves the phone. */
export function setSentryUser(userId: string | null) {
  sdk?.setUser(userId ? { id: userId } : null);
}

/** Sentry.wrap for the root component; the component itself when Sentry is off. */
export function wrapRoot<P extends Record<string, unknown>>(component: ComponentType<P>): ComponentType<P> {
  return sdk ? sdk.wrap(component) : component;
}

/** Test seam. */
export function __resetSentryForTests() {
  sdk = null;
}
