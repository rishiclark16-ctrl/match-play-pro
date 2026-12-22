/** Tests the FCM half of the send-push edge function (pure; no Deno imports). */
import { describe, expect, it } from 'bun:test';
import {
  buildFcmMessage, fcmData, fcmErrorReason, isDeadFcmReason, parseServiceAccount, sendFcm,
  type ServiceAccount,
} from '../../../supabase/functions/send-push/fcm';

const note = {
  title: 'Press', body: 'Jack pressed', type: 'pressedBack',
  data: { roundId: 'r1' }, collapseId: 'pressedBack:r1', ttlSeconds: 300,
};

async function testAccount(): Promise<{ account: ServiceAccount; publicKey: CryptoKey }> {
  const pair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true, ['sign', 'verify'],
  ) as CryptoKeyPair;
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey) as ArrayBuffer);
  const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...der))}\n-----END PRIVATE KEY-----\n`;
  const account = parseServiceAccount(JSON.stringify({ project_id: 'p1', client_email: 'a@p1.test', private_key: pem }))!;
  return { account, publicKey: pair.publicKey };
}

const fromB64Url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

describe('parseServiceAccount', () => {
  it('is null without a usable secret', () => {
    expect(parseServiceAccount(undefined)).toBeNull();
    expect(parseServiceAccount('not json')).toBeNull();
    expect(parseServiceAccount('{"project_id":"p"}')).toBeNull();
  });
});

describe('FCM message', () => {
  it('sends strings only, without reserved keys', () => {
    expect(fcmData({ a: 1, b: 'x', c: null, from: 'y', 'google.x': 'z', gcm: 'q', d: { e: true } }, 't'))
      .toEqual({ a: '1', b: 'x', d: '{"e":true}', type: 't' });
  });
  it('carries what the app routes on, expiry and collapse tag', () => {
    const { message } = buildFcmMessage('tok', note);
    expect(message.data).toEqual({ roundId: 'r1', type: 'pressedBack' });
    expect(message.android.ttl).toBe('300s');
    expect(message.android.notification.tag).toBe('pressedBack:r1');
  });
  it('treats only UNREGISTERED as a dead token', () => {
    const body = JSON.stringify({ error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } });
    expect(isDeadFcmReason(fcmErrorReason(404, body))).toBe(true);
    expect(isDeadFcmReason(fcmErrorReason(400, '{"error":{"status":"INVALID_ARGUMENT"}}'))).toBe(false);
    expect(fcmErrorReason(500, 'oops')).toBeNull();
    expect(fcmErrorReason(200, '')).toBeNull();
  });
});

describe('sendFcm', () => {
  it('signs in with the service account and posts one message per token', async () => {
    const { account, publicKey } = await testAccount();
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (url === account.tokenUri) return Response.json({ access_token: 'at' });
      return String(init.body).includes('gone')
        ? new Response(JSON.stringify({ error: { details: [{ errorCode: 'UNREGISTERED' }] } }), { status: 404 })
        : Response.json({ name: 'ok' });
    }) as unknown as typeof fetch;

    const results = await sendFcm(account, [{ profileId: 'u1', token: 'good' }, { profileId: 'u2', token: 'gone' }], note, fake);

    expect(results.map((r) => [r.status, r.dead])).toEqual([[200, false], [404, true]]);
    expect(calls[1].url).toBe('https://fcm.googleapis.com/v1/projects/p1/messages:send');
    expect((calls[1].init.headers as Record<string, string>).authorization).toBe('Bearer at');
    const [header, claims, signature] = new URLSearchParams(String(calls[0].init.body)).get('assertion')!.split('.');
    expect(await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5', publicKey, fromB64Url(signature), new TextEncoder().encode(`${header}.${claims}`),
    )).toBe(true);
    expect(JSON.parse(new TextDecoder().decode(fromB64Url(claims))).iss).toBe('a@p1.test');
  });
  it('reports, and does not throw or delete, when sign-in fails', async () => {
    const { account } = await testAccount();
    const fake = (async () => new Response('no', { status: 401 })) as unknown as typeof fetch;
    const results = await sendFcm(account, [{ profileId: 'u1', token: 't' }], note, fake);
    expect(results).toMatchObject([{ status: 0, dead: false }]);
  });
  it('does nothing without targets', async () => {
    const { account } = await testAccount();
    expect(await sendFcm(account, [], note, (() => { throw new Error('called'); }) as unknown as typeof fetch)).toEqual([]);
  });
});
