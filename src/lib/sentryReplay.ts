/**
 * Sentry Session Replay, added to the running client a few seconds after
 * Sentry starts (Sentry's documented lazy-loading pattern). It is the largest
 * part of the SDK, so it gets its own chunk. Loaded only by `./sentry.ts`.
 */
import { addIntegration, replayIntegration } from '@sentry/react';

export function addReplay() {
  addIntegration(
    replayIntegration({
      maskAllText: true,
      blockAllMedia: true,
    }),
  );
}
