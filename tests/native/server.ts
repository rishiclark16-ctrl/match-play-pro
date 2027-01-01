/**
 * Fake Supabase for the native iOS suite (Maestro). The simulator app is built with
 * VITE_SUPABASE_URL=http://127.0.0.1:54321, so it never touches production.
 * Same data and request handling as the browser QA suite (tests/qa/fixtures.ts).
 *
 *   bun tests/native/server.ts            # listens on 127.0.0.1:54321
 *   POST /__scenario {"tier":"free"}      # reset all data to a scenario (BackendOptions)
 *   GET  /__writes                        # everything the app saved since the reset
 *   POST /__score {"player_id","hole_number","strokes"}  # another group scores: saves it and
 *        pushes the tournament's live broadcast, like the production trigger does
 *   GET  /__health
 *
 * Every request is logged as one JSON line to stdout (CI keeps it as an artifact).
 */
import { buildState, handleRequest, realtimeReply, saveOtherGroupScore, parsePhx, type BackendOptions, type MockState } from '../qa/fixtures';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Socket = { send: (m: string) => void } & Record<string, any>;
const joined = new Map<Socket, Set<string>>();
const usesArrays = new Map<Socket, boolean>();

const PORT = Number(process.env.MOCK_PORT || 54321);
let state: MockState = buildState({ signedIn: false });
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS,HEAD',
  'access-control-expose-headers': 'content-range',
};
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...cors, ...headers } });

Bun.serve({
  port: PORT,
  hostname: '127.0.0.1',
  async fetch(req, server) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/realtime/')) {
      if (server.upgrade(req)) return undefined;
      return json({ error: 'upgrade failed' }, 400);
    }
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (url.pathname === '/__health') return json({ ok: true });
    if (url.pathname === '/__writes') return json(state.writes);
    if (url.pathname === '/__scenario') {
      const opts = (await req.json().catch(() => ({}))) as BackendOptions;
      state = buildState(opts);
      console.log(JSON.stringify({ scenario: opts }));
      return json({ ok: true });
    }
    if (url.pathname === '/__score') {
      const b = (await req.json().catch(() => ({}))) as { player_id?: string; hole_number?: number; strokes?: number };
      const saved = saveOtherGroupScore(state, b);
      if (!saved.ok) return json({ error: 'player_id, hole_number, strokes' }, 400);
      let pushed = 0;
      for (const [ws, topics] of joined) {
        if (saved.topic && saved.frame && topics.has(saved.topic)) { ws.send(saved.frame(usesArrays.get(ws) ?? true)); pushed++; }
      }
      console.log(JSON.stringify({ score: b, pushed }));
      return json({ ok: true, pushed });
    }
    const text = req.method === 'GET' || req.method === 'HEAD' ? '' : await req.text();
    let body: unknown = text;
    try { body = text ? JSON.parse(text) : null; } catch { /* form or raw text */ }
    const res = handleRequest(state, { url: req.url, method: req.method, accept: req.headers.get('accept') ?? '', body });
    console.log(JSON.stringify({ m: req.method, p: url.pathname + url.search, s: res?.status ?? 'hang' }));
    if (!res) return new Promise<Response>(() => {}); // hung server
    return json(res.json, res.status, res.headers);
  },
  websocket: {
    message(ws, raw) {
      const p = parsePhx(String(raw));
      if (p) {
        const key = ws as unknown as Socket;
        const topics = joined.get(key) ?? new Set<string>();
        if (p.msg.event === 'phx_join' && p.msg.topic) topics.add(p.msg.topic);
        if (p.msg.event === 'phx_leave' && p.msg.topic) topics.delete(p.msg.topic);
        joined.set(key, topics);
        usesArrays.set(key, p.arrays);
      }
      const reply = realtimeReply(String(raw));
      if (reply) ws.send(reply);
    },
    close(ws) { joined.delete(ws as unknown as Socket); usesArrays.delete(ws as unknown as Socket); },
  },
});
console.log(JSON.stringify({ listening: `http://127.0.0.1:${PORT}` }));
