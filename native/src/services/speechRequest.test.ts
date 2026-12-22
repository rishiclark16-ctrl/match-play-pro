import { describe, expect, test } from 'bun:test';
import { speechHeaders, contentTypeForUri } from './speechRequest';

const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '');
describe('speech request', () => {
  test('HS256 token goes as Bearer', () => {
    const h = speechHeaders(`${b64({ alg: 'HS256' })}.x.y`, 'anon', 'audio/mp4', ['Sam', 'Jack']);
    expect(h.Authorization).toBe(`Bearer ${b64({ alg: 'HS256' })}.x.y`);
    expect(h['X-User-Token']).toBeUndefined();
    expect(h['X-Player-Names']).toBe('Sam,Jack');
  });
  test('ES256 token goes in X-User-Token with anon Bearer', () => {
    const t = `${b64({ alg: 'ES256', kid: 'k' })}.x.y`;
    const h = speechHeaders(t, 'anon', 'audio/mp4', []);
    expect(h.Authorization).toBe('Bearer anon');
    expect(h['X-User-Token']).toBe(t);
  });
  test('content type from file', () => {
    expect(contentTypeForUri('file:///a/rec.m4a')).toBe('audio/mp4');
    expect(contentTypeForUri('file:///a/rec.wav')).toBe('audio/wav');
  });
});
