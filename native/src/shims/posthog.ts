/** Native stand-in for src/lib/posthog.ts, for shared modules that import `capture`. */
import { track, type Props } from '../services/analytics';

export function capture(event: string, properties?: Record<string, unknown>) {
  track(event, properties as Props | undefined);
}
