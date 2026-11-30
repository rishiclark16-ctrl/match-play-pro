/**
 * The PostHog SDK itself (~180 kB). Only ever loaded with a dynamic import
 * from `./posthog.ts` after the first screen has painted. Import from
 * `@/lib/posthog`, never from here.
 */
import posthog from 'posthog-js';

export type PostHogClient = typeof posthog;

export function startPostHog(key: string, host: string, platform: string, isNative: boolean): PostHogClient {
  posthog.init(key, {
    api_host: host,
    // Capture pageviews automatically on route changes
    capture_pageview: true,
    // Capture pageleave events for session duration
    capture_pageleave: true,
    // Respect Do Not Track browser setting
    respect_dnt: true,
    // Disable session recording on native (webview limitations)
    disable_session_recording: isNative,
    // Hide in-app survey/feedback widget
    disable_surveys: true,
    // Persist across sessions
    persistence: 'localStorage',
    // Bootstrap with platform info
    bootstrap: {
      distinctID: undefined, // Will be set on identify()
    },
  });
  // Registered before the queued events are replayed, so they carry it too.
  posthog.register({ platform, app_type: isNative ? 'native' : 'web' });
  return posthog;
}
