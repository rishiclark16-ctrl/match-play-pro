/**
 * Product analytics facade.
 *
 * The PostHog SDK (`./posthogSdk.ts`, ~180 kB) is loaded with a dynamic
 * import after the first screen has painted, so it isn't parsed at launch.
 * Calls made before then are queued in order (events keep the time they
 * happened) and replayed once it's ready. Feature-flag reads return their
 * "off" value until then.
 */
import { Capacitor } from '@capacitor/core';
import { whenIdle } from './whenIdle';
import type { PostHogClient } from './posthogSdk';

type QueuedCall = (ph: PostHogClient) => void;

const POSTHOG_KEY = 'phc_wGZn3jEzjNtV3iQVoKfcFXWvVTbDTpbdPr4RANf7xnha';
const POSTHOG_HOST = import.meta.env.VITE_POSTHOG_HOST || 'https://us.i.posthog.com';

const MAX_QUEUED = 200;
const MAX_LOAD_ATTEMPTS = 3;

let enabled = false;
let client: PostHogClient | null = null;
let loadPromise: Promise<PostHogClient | null> | null = null;
let loadAttempts = 0;
let queue: QueuedCall[] = [];
let loader: () => Promise<typeof import('./posthogSdk')> = () => import('./posthogSdk');
/** Bumped by the test seam so a retry scheduled by an earlier test is ignored. */
let generation = 0;

function withClient(call: QueuedCall) {
  if (!enabled) return;
  if (client) {
    call(client);
    return;
  }
  if (queue.length >= MAX_QUEUED) queue.shift();
  queue.push(call);
}

/**
 * Load and start PostHog now (normally called for you after first paint).
 * Resolves to null when analytics is off or couldn't load.
 */
export function loadPostHog(): Promise<PostHogClient | null> {
  if (!enabled) return Promise.resolve(null);
  if (client) return Promise.resolve(client);
  if (loadPromise) return loadPromise;

  loadAttempts++;
  const gen = generation;
  loadPromise = loader()
    .then((mod) => {
      if (gen !== generation) return null;
      const isNative = Capacitor.isNativePlatform();
      const ph = mod.startPostHog(
        POSTHOG_KEY,
        POSTHOG_HOST,
        isNative ? Capacitor.getPlatform() : 'web',
        isNative,
      );
      client = ph;
      const pending = queue;
      queue = [];
      for (const call of pending) {
        try {
          call(ph);
        } catch {
          // A bad queued call must not stop the rest.
        }
      }
      return ph;
    })
    .catch(() => {
      if (gen !== generation) return null;
      loadPromise = null;
      if (loadAttempts >= MAX_LOAD_ATTEMPTS) {
        enabled = false;
        queue = [];
      } else {
        // Try again later (e.g. the chunk failed to download on the web).
        whenIdle(
          () => {
            if (gen === generation) void loadPostHog();
          },
          { fallbackMs: 10000, maxMs: 30000 },
        );
      }
      return null;
    });
  return loadPromise;
}

/**
 * Initialize PostHog analytics. Call once before the app renders; the SDK
 * itself loads after the first paint.
 */
export function initPostHog() {
  if (!POSTHOG_KEY || enabled) return;
  enabled = true;
  whenIdle(() => {
    void loadPostHog();
  });
}

/** Test seam: run the facade against a fake SDK. Not for app code. */
export function __setPostHogForTests(options: {
  loader?: () => Promise<typeof import('./posthogSdk')>;
  enabled?: boolean;
  reset?: boolean;
}) {
  if (options.reset) {
    generation++;
    client = null;
    loadPromise = null;
    loadAttempts = 0;
    queue = [];
  }
  if (options.loader) loader = options.loader;
  if (options.enabled !== undefined) enabled = options.enabled;
}

/** Number of calls waiting for the SDK (for tests and debugging). */
export function pendingPostHogCalls(): number {
  return queue.length;
}

/**
 * Identify a user after authentication.
 * Links anonymous events to this user.
 */
export function identifyUser(userId: string, properties?: Record<string, unknown>) {
  withClient((ph) => ph.identify(userId, properties));
}

/**
 * Reset identity on sign out.
 */
export function resetUser() {
  withClient((ph) => ph.reset());
}

/**
 * Capture a custom event.
 */
export function capture(event: string, properties?: Record<string, unknown>) {
  if (client) {
    client.capture(event, properties);
    return;
  }
  // Keep when it happened, not when the queue is flushed.
  const timestamp = new Date();
  withClient((ph) => ph.capture(event, properties, { timestamp }));
}

/**
 * Check if a feature flag is enabled. False until PostHog has loaded.
 */
export function isFeatureEnabled(flag: string): boolean {
  if (!client) return false;
  return client.isFeatureEnabled(flag) ?? false;
}

/**
 * Get a feature flag value (for multivariate flags). Undefined until PostHog
 * has loaded.
 */
export function getFeatureFlag(flag: string): string | boolean | undefined {
  if (!client) return undefined;
  return client.getFeatureFlag(flag);
}

/**
 * Register super properties (attached to all future events).
 */
export function registerSuperProperties(properties: Record<string, unknown>) {
  withClient((ph) => ph.register(properties));
}
