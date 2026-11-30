type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
};

interface WhenIdleOptions {
  /** Delay used where requestIdleCallback doesn't exist (Safari / iOS WKWebView). */
  fallbackMs?: number;
  /** requestIdleCallback timeout: run even if the main thread never goes idle. */
  idleTimeoutMs?: number;
  /** Hard cap: run by then no matter what (rAF doesn't fire in a hidden tab). */
  maxMs?: number;
}

/**
 * Run `cb` once, after the first frame has painted and the main thread is
 * idle. Used to load non-critical SDKs (Sentry, PostHog) off the launch path.
 */
export function whenIdle(
  cb: () => void,
  { fallbackMs = 1500, idleTimeoutMs = 4000, maxMs = 10000 }: WhenIdleOptions = {},
): void {
  let done = false;
  const runOnce = () => {
    if (done) return;
    done = true;
    cb();
  };

  if (typeof window === 'undefined') {
    setTimeout(runOnce, 0);
    return;
  }

  const w = window as IdleWindow;
  const scheduleIdle = () => {
    if (typeof w.requestIdleCallback === 'function') {
      w.requestIdleCallback(runOnce, { timeout: idleTimeoutMs });
    } else {
      setTimeout(runOnce, fallbackMs);
    }
  };

  if (typeof w.requestAnimationFrame === 'function') {
    // rAF fires just before the next paint; the timeout lands after it.
    w.requestAnimationFrame(() => setTimeout(scheduleIdle, 0));
  } else {
    scheduleIdle();
  }
  setTimeout(runOnce, maxMs);
}
