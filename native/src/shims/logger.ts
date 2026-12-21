/**
 * Native stand-in for src/lib/logger.ts (which loads the web Sentry SDK).
 * Same API. Sentry for React Native gets wired in here later.
 */
type Opts = { data?: Record<string, unknown>; report?: boolean; [k: string]: unknown };
const out = (fn: (...a: unknown[]) => void) => (msg: string, opts?: Opts | unknown) => { if (__DEV__) fn(msg, opts ?? ''); };
export const logger = { debug: out(console.log), info: out(console.info), warn: out(console.warn), error: out(console.error) };
export default logger;
