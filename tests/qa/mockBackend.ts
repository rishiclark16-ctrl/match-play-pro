/**
 * Deterministic backend for QA runs, served to the browser through Playwright routes.
 * The data and request handling live in fixtures.ts (shared with the native suite).
 */
import type { Page, Route } from '@playwright/test';
import { buildState, handleRequest, realtimeReply, saveOtherGroupScore, parsePhx, type BackendOptions, type Write } from './fixtures';

export { UID, R_LIVE, R_DONE, SENTENCE, holeInfo, T_ID, T_CODE } from './fixtures';
export type { BackendOptions } from './fixtures';

export interface Backend {
  /** Every POST/PATCH/upsert the app sent, by table. */
  writes: Write[];
  tables: ReturnType<typeof buildState>['tables'];
  /** Another group saves a score; pushes the tournament's live broadcast to the open socket. */
  pushScore: (b: { player_id: string; hole_number: number; strokes: number }) => number;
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
  const sockets: { ws: { send: (m: string) => void }; topics: Set<string>; arrays: boolean }[] = [];
  await page.routeWebSocket(/supabase\.co\/realtime/, ws => {
    const entry = { ws, topics: new Set<string>(), arrays: true };
    sockets.push(entry);
    ws.onMessage(raw => {
      const p = parsePhx(String(raw));
      if (p) { entry.arrays = p.arrays; if (p.msg.event === 'phx_join' && p.msg.topic) entry.topics.add(p.msg.topic); }
      const reply = realtimeReply(String(raw)); if (reply) ws.send(reply);
    });
  });

  // External analytics only: the app's own bundled sentry/posthog modules must still load.
  await page.route(/^https:\/\/[^/]*(sentry\.io|posthog\.com)/, r => r.abort());
  const pushScore: Backend['pushScore'] = b => {
    const saved = saveOtherGroupScore(state, b);
    if (!saved.ok || !saved.topic || !saved.frame) return 0;
    const to = sockets.filter(x => x.topics.has(saved.topic!));
    to.forEach(x => x.ws.send(saved.frame!(x.arrays)));
    return to.length;
  };
  return { writes: state.writes, tables: state.tables, pushScore };
}
