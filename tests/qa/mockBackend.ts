/**
 * Deterministic backend for QA runs, served to the browser through Playwright routes.
 * The data and request handling live in fixtures.ts (shared with the native suite).
 */
import type { Page, Route } from '@playwright/test';
import { buildState, handleRequest, realtimeReply, type BackendOptions, type Write } from './fixtures';

export { UID, R_LIVE, R_DONE, SENTENCE, holeInfo } from './fixtures';
export type { BackendOptions } from './fixtures';

export interface Backend {
  /** Every POST/PATCH/upsert the app sent, by table. */
  writes: Write[];
}

export async function mockBackend(page: Page, opts: BackendOptions = {}): Promise<Backend> {
  const state = buildState(opts);

  await page.addInitScript(([s, seen]) => {
    if (s) localStorage.setItem('sb-puqgbsxabcyxrbwwoznn-auth-token', JSON.stringify(s));
    if (!seen) return;
    localStorage.setItem('ai_builder_tutorial_seen_v1', '1');
    localStorage.setItem('match_tutorial_seen', '1');
    localStorage.setItem('match-golf-settings', JSON.stringify({ tutorialDismissed: true, tutorialViewCount: 9 }));
  }, [opts.signedIn === false ? null : state.session, opts.tutorialsSeen !== false] as const);

  await page.route(/supabase\.co/, async (r: Route) => {
    const req = r.request();
    let body: unknown = null;
    if (req.method() !== 'GET' && req.method() !== 'HEAD') {
      try { body = req.postDataJSON(); } catch { body = req.postData(); }
    }
    const res = handleRequest(state, { url: req.url(), method: req.method(), accept: req.headers()['accept'], body });
    if (!res) return; // hung server
    return r.fulfill({ status: res.status, json: res.json, headers: res.headers });
  });
  // Realtime: answer the Phoenix handshake so live screens show "Live" every run.
  await page.routeWebSocket(/supabase\.co\/realtime/, ws => {
    ws.onMessage(raw => { const reply = realtimeReply(String(raw)); if (reply) ws.send(reply); });
  });

  // External analytics only: the app's own bundled sentry/posthog modules must still load.
  await page.route(/^https:\/\/[^/]*(sentry\.io|posthog\.com)/, r => r.abort());
  return { writes: state.writes, tables: state.tables };
}
