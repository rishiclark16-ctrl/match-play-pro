/**
 * Product analytics for the native app, mirroring src/lib/posthog.ts (same project,
 * same event names). Ids and counts only: never names, sentences or emails.
 * The SDK is required lazily, so tests (bun) never load native modules.
 */

export type Props = Record<string, string | number | boolean | string[]>;

export interface AnalyticsClient {
  capture(event: string, properties?: Props): void;
  identify(userId: string): void;
  reset(): void;
}

export interface AnalyticsConfig {
  key: string;
  host: string;
  /** False in development and against a local backend (tests, CI simulators). */
  enabled: boolean;
}

export function createAnalytics(config: AnalyticsConfig, load: (c: AnalyticsConfig) => AnalyticsClient) {
  let client: AnalyticsClient | null | undefined;
  let userId: string | null = null;
  const holes = new Set<string>();

  const get = (): AnalyticsClient | null => {
    if (client !== undefined) return client;
    if (!config.enabled || !config.key) return (client = null);
    try { client = load(config); } catch { client = null; }
    return client;
  };
  // Analytics must never break the app.
  const run = (fn: (c: AnalyticsClient) => void) => {
    const c = get();
    if (c) try { fn(c); } catch { /* ignore */ }
  };
  const track = (event: string, props?: Props) => run(c => c.capture(event, props));

  return {
    init() { get(); },
    track,
    /** Identify on sign in; reset on sign out. Safe to call on every auth change. */
    identify(id: string | null) {
      if (id === userId) return;
      const previous = userId;
      userId = id;
      run(c => {
        if (previous) c.reset();
        if (id) c.identify(id);
      });
    },
    /** Once per hole per round, like the web funnel. */
    trackHoleScored(roundId: string, holeNumber: number) {
      const key = `${roundId}:${holeNumber}`;
      if (holes.has(key)) return;
      holes.add(key);
      track('round_hole_scored', { round_id: roundId, hole_number: holeNumber });
    },
    /** For round creation. `guests` = players added by name, without an account. */
    trackRoundCreated(r: { roundId: string; guests: number; holes: number; playerCount: number; gameTypes: string[]; hasStakes: boolean }) {
      track('round_created', {
        round_id: r.roundId, guests: r.guests, holes: r.holes, player_count: r.playerCount,
        game_types: r.gameTypes, has_stakes: r.hasStakes,
      });
    },
  };
}

/** A first sign-in, not a returning one (same test as the web's Apple sign-in). */
export function isNewSignUp(user: { created_at?: string; last_sign_in_at?: string } | null | undefined): boolean {
  if (!user?.created_at || !user.last_sign_in_at) return false;
  return Math.abs(new Date(user.created_at).getTime() - new Date(user.last_sign_in_at).getTime()) < 60_000;
}

export function analyticsEnabled(dev: boolean, supabaseUrl: string | undefined): boolean {
  return !dev && !/\/\/(127\.0\.0\.1|localhost)\b/.test(supabaseUrl ?? '');
}

function loadPostHog({ key, host }: AnalyticsConfig): AnalyticsClient {
  const { PostHog } = require('posthog-react-native') as typeof import('posthog-react-native');
  const { Platform } = require('react-native') as typeof import('react-native');
  const storage = require('@react-native-async-storage/async-storage').default;
  const ph = new PostHog(key, { host, customStorage: storage, captureAppLifecycleEvents: true });
  ph.register({ platform: Platform.OS, app_type: 'native', runtime: 'react-native' });
  return {
    capture: (event, props) => { ph.capture(event, props); },
    identify: (id) => { ph.identify(id); },
    reset: () => { ph.reset(); ph.register({ platform: Platform.OS, app_type: 'native', runtime: 'react-native' }); },
  };
}

const analytics = createAnalytics(
  {
    // PostHog project keys are public; this is the one in src/lib/posthog.ts.
    key: process.env.EXPO_PUBLIC_POSTHOG_KEY ?? 'phc_wGZn3jEzjNtV3iQVoKfcFXWvVTbDTpbdPr4RANf7xnha',
    host: process.env.EXPO_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com',
    enabled: analyticsEnabled(typeof __DEV__ !== 'undefined' ? __DEV__ : true, process.env.EXPO_PUBLIC_SUPABASE_URL),
  },
  loadPostHog,
);

export const { init: initAnalytics, track, identify, trackHoleScored, trackRoundCreated } = analytics;
