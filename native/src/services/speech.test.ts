/** The speech-to-text request the app sends, compared with web src/lib/speechProvider.ts. */
import { describe, expect, it, mock } from 'bun:test';

let token: string | null = null;
const supabase = { auth: { getSession: async () => ({ data: { session: token ? { access_token: token } : null } }) } };
const URL_ = 'https://x.supabase.co';
mock.module('expo-audio', () => ({
  RecordingPresets: { HIGH_QUALITY: {} }, requestRecordingPermissionsAsync: async () => ({ granted: true }),
  setAudioModeAsync: async () => {}, useAudioRecorder: () => ({}),
}));
mock.module('../supabase', () => ({ supabase, SUPABASE_URL: URL_, SUPABASE_KEY: 'anon' }));
mock.module('../../../src/integrations/supabase/client', () => ({ supabase }));
mock.module('@/integrations/supabase/client', () => ({ supabase }));

const { transcribeFile } = await import('./speech');
const { speechHeaders, errorMessage, contentTypeForUri } = await import('./speechRequest');
const webPath: string = '../../../src/lib/speechProvider';
const web = await import(webPath);

const jwt = (alg: string) => `${btoa(JSON.stringify({ alg })).replace(/=+$/, '')}.x.y`;
const audio = new Blob(['abc'], { type: 'audio/mp4' });

async function withFetch<T>(reply: () => Response, fn: () => Promise<T>) {
  const real = globalThis.fetch;
  const log = console.log;
  const error = console.error;
  const sent: { url: string; init: RequestInit }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (url.startsWith('file:')) return { blob: async () => audio };
    sent.push({ url, init: init! });
    return reply();
  }) as typeof fetch;
  console.log = console.error = () => {};
  try { return { result: await fn(), sent }; }
  finally { globalThis.fetch = real; console.log = log; console.error = error; }
}
const ok = () => new Response(JSON.stringify({ transcript: 'four', alternatives: [], confidence: 1 }));

describe('transcribeFile', () => {
  for (const alg of ['HS256', 'ES256']) {
    it(`sends what the web sends (${alg} token)`, async () => {
      token = jwt(alg);
      process.env.VITE_SUPABASE_URL = URL_;
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'anon';
      const n = await withFetch(ok, () => transcribeFile('file:///tmp/rec.m4a', ['Sam', 'Jack']));
      const w = await withFetch(ok, () => web.transcribeAudio(audio, ['Sam', 'Jack']));
      expect(n.result).toEqual(w.result);
      expect(n.sent[0].url).toBe(`${URL_}/functions/v1/speech-to-text`);
      expect(n.sent[0].url).toBe(w.sent[0].url);
      expect(n.sent[0].init.method).toBe('POST');
      expect(n.sent[0].init.headers).toEqual(w.sent[0].init.headers);
      expect(n.sent[0].init.body).toBe(audio);
    });
  }
  it('signed out sends nothing', async () => {
    token = null;
    const run = await withFetch(ok, () => transcribeFile('file:///r.m4a').then(() => 'sent', (e: Error) => e.message));
    expect(run.result).toBe('Not authenticated');
    expect(run.sent).toHaveLength(0);
  });
  it('a server error carries its message', async () => {
    token = jwt('HS256');
    const run = await withFetch(() => new Response('{"error":"Too many requests"}', { status: 429 }),
      () => transcribeFile('file:///r.m4a').then(() => 'ok', (e: Error) => e.message));
    expect(run.result).toBe('Too many requests');
  });
});

describe('request pieces', () => {
  it('a token that is not a JWT goes as it is', () => {
    expect(speechHeaders('junk', 'anon', 'audio/mp4', []).Authorization).toBe('Bearer junk');
  });
  it('unreadable error bodies fall back to one message', async () => {
    for (const body of ['<html>', '{}', 'null']) expect(await errorMessage({ text: async () => body })).toBe('Transcription failed');
    expect(await errorMessage({ text: () => Promise.reject(new Error('x')) })).toBe('Transcription failed');
  });
  it('content type ignores a query string and case', () => {
    expect(contentTypeForUri('file:///a/REC.WAV?x=1')).toBe('audio/wav');
    expect(contentTypeForUri('file:///a/noext')).toBe('audio/mp4');
  });
});
