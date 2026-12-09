/**
 * Error tracking facade.
 *
 * The Sentry SDK (`./sentrySdk.ts`, ~250 kB) is loaded with a dynamic import
 * after the first screen has painted, and Session Replay (`./sentryReplay.ts`)
 * a few seconds after that, so neither is parsed at launch.
 *
 * Nothing is lost while the SDK loads:
 * - every call below made before it's ready is queued (in order, with the
 *   breadcrumb's original time) and replayed once it's ready;
 * - `initSentry()` listens for uncaught errors and unhandled rejections until
 *   Sentry's own handlers take over, and queues them;
 * - an error reported before the SDK is ready starts loading it straight away
 *   rather than waiting for the idle slot.
 */
import type { SeverityLevel } from '@sentry/react';
import { Capacitor } from '@capacitor/core';
import { whenIdle } from './whenIdle';

type SentrySdk = typeof import('./sentrySdk');
type QueuedCall = (sdk: SentrySdk) => void;

const SENTRY_DSN: string | undefined = import.meta.env.VITE_SENTRY_DSN;
const IS_PRODUCTION = import.meta.env.PROD;
const SENTRY_RELEASE: string | undefined = import.meta.env.VITE_SENTRY_RELEASE;

/** Oldest calls are dropped beyond this (Sentry keeps 100 breadcrumbs too). */
const MAX_QUEUED = 100;
const MAX_LOAD_ATTEMPTS = 3;
/** Replay starts this long after Sentry itself, off the launch path. */
const REPLAY_DELAY_MS = 5000;

let enabled = false;
let sdk: SentrySdk | null = null;
let loadPromise: Promise<SentrySdk | null> | null = null;
let loadAttempts = 0;
let queue: QueuedCall[] = [];
let loader: () => Promise<SentrySdk> = () => import('./sentrySdk');
let replayLoader: (() => Promise<{ addReplay: () => void }>) | null = () => import('./sentryReplay');
let removeEarlyHandlers: (() => void) | null = null;
/** Bumped by the test seam so a retry scheduled by an earlier test is ignored. */
let generation = 0;

function enqueue(call: QueuedCall) {
  if (queue.length >= MAX_QUEUED) queue.shift();
  queue.push(call);
}

/** Run now if the SDK is ready, otherwise queue it. */
function withSdk(call: QueuedCall) {
  if (!enabled) return;
  if (sdk) {
    call(sdk);
    return;
  }
  enqueue(call);
}

/** Like withSdk, but an error shouldn't wait for the idle slot. */
function withSdkUrgent(call: QueuedCall) {
  withSdk(call);
  if (enabled && !sdk) void loadSentry();
}

function installEarlyHandlers() {
  if (typeof window === 'undefined' || removeEarlyHandlers) return;
  const onError = (event: ErrorEvent) => {
    const error = event.error ?? new Error(event.message || 'Uncaught error');
    withSdkUrgent((s) => s.captureException(error, { extra: { capturedBeforeSdk: true } }));
  };
  const onRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    withSdkUrgent((s) =>
      s.captureException(reason, { extra: { capturedBeforeSdk: true, unhandledRejection: true } }),
    );
  };
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  removeEarlyHandlers = () => {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
    removeEarlyHandlers = null;
  };
}

function scheduleReplay() {
  if (!IS_PRODUCTION || !replayLoader) return; // replay sample rates are 0 outside production
  const load = replayLoader;
  setTimeout(() => {
    whenIdle(() => {
      load()
        .then((m) => m.addReplay())
        .catch(() => {
          // Replay is optional; errors are still captured without it.
        });
    });
  }, REPLAY_DELAY_MS);
}

/**
 * Load and start the SDK now (normally called for you after first paint).
 * Resolves to null when Sentry is off or couldn't load.
 */
export function loadSentry(): Promise<SentrySdk | null> {
  if (!enabled) return Promise.resolve(null);
  if (sdk) return Promise.resolve(sdk);
  if (loadPromise) return loadPromise;

  loadAttempts++;
  const gen = generation;
  loadPromise = loader()
    .then((mod) => {
      if (gen !== generation) return null;
      mod.startSentry({
        dsn: SENTRY_DSN as string,
        production: IS_PRODUCTION,
        release: SENTRY_RELEASE,
        platform: Capacitor.isNativePlatform() ? Capacitor.getPlatform() : 'web',
      });
      sdk = mod;
      // Sentry's global handlers are live now; ours would double-report.
      removeEarlyHandlers?.();
      const pending = queue;
      queue = [];
      for (const call of pending) {
        try {
          call(mod);
        } catch {
          // A bad queued call must not stop the rest.
        }
      }
      scheduleReplay();
      return mod;
    })
    .catch(() => {
      if (gen !== generation) return null;
      loadPromise = null;
      if (loadAttempts >= MAX_LOAD_ATTEMPTS) {
        // Give up for this launch rather than queueing forever.
        enabled = false;
        queue = [];
        removeEarlyHandlers?.();
      } else {
        // Try again later (e.g. the chunk failed to download on the web). An
        // error reported in the meantime retries straight away.
        whenIdle(
          () => {
            if (gen === generation) void loadSentry();
          },
          { fallbackMs: 10000, maxMs: 30000 },
        );
      }
      return null;
    });
  return loadPromise;
}

/**
 * Turn on error tracking. Call once, before the app renders. Starts catching
 * uncaught errors immediately and loads the SDK after the first paint.
 * Does nothing without a DSN.
 */
export function initSentry() {
  if (!SENTRY_DSN || enabled) return;
  enabled = true;
  installEarlyHandlers();
  whenIdle(() => {
    void loadSentry();
  });
}

/** Test seam: run the facade against a fake SDK. Not for app code. */
export function __setSentryForTests(options: {
  loader?: () => Promise<SentrySdk>;
  replayLoader?: (() => Promise<{ addReplay: () => void }>) | null;
  enabled?: boolean;
  reset?: boolean;
}) {
  if (options.reset) {
    generation++;
    removeEarlyHandlers?.();
    sdk = null;
    loadPromise = null;
    loadAttempts = 0;
    queue = [];
  }
  if (options.loader) loader = options.loader;
  if (options.replayLoader !== undefined) replayLoader = options.replayLoader;
  if (options.enabled !== undefined) {
    enabled = options.enabled;
    if (enabled) installEarlyHandlers();
  }
}

/** Number of calls waiting for the SDK (for tests and debugging). */
export function pendingSentryCalls(): number {
  return queue.length;
}

/**
 * Set user context for error tracking
 */
export function setSentryUser(user: { id: string; email?: string } | null) {
  withSdk((s) => s.setUser(user ? { id: user.id, email: user.email } : null));
}

/**
 * Set subscription tier tag for filtering errors by plan
 */
export function setSentrySubscription(isPro: boolean) {
  withSdk((s) => s.setTag('subscription', isPro ? 'pro' : 'free'));
}

/**
 * Set the current route for context
 */
export function setSentryRoute(route: string) {
  withSdk((s) => s.setTag('route', route));
}

/**
 * Capture an exception with optional context
 */
export function captureException(
  error: Error,
  context?: Record<string, unknown>
) {
  withSdkUrgent((s) => s.captureException(error, { extra: context }));
}

/**
 * Capture a message with optional level
 */
export function captureMessage(
  message: string,
  level: SeverityLevel = 'info'
) {
  const call: QueuedCall = (s) => s.captureMessage(message, level);
  if (level === 'error' || level === 'fatal') withSdkUrgent(call);
  else withSdk(call);
}

/**
 * Add breadcrumb for debugging
 */
export function addBreadcrumb(
  category: string,
  message: string,
  data?: Record<string, unknown>
) {
  // Keep the time it happened, not the time the queue is flushed.
  const timestamp = Date.now() / 1000;
  withSdk((s) => s.addBreadcrumb({ category, message, data, level: 'info', timestamp }));
}

/**
 * Set custom tag for filtering
 */
export function setTag(key: string, value: string) {
  withSdk((s) => s.setTag(key, value));
}

/**
 * Wrap an async operation with a performance span.
 * Before the SDK has loaded the operation simply runs untraced.
 */
export async function withSpan<T>(
  name: string,
  op: string,
  fn: () => Promise<T>
): Promise<T> {
  if (!sdk) return fn();
  return sdk.startSpan({ name, op }, async () => {
    return fn();
  });
}
