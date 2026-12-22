import { describe, expect, test } from 'bun:test';
import { isPublicRoute } from './publicRoutes';

describe('isPublicRoute', () => {
  test('public', () => {
    for (const p of ['/engine-check', '/round/demo', '/sign-in', '/dev/ui', '/round/demo/', '/round/demo-wolf', '/round/demo/complete', '/join', '/join/FARE42']) expect(isPublicRoute(p)).toBe(true);
  });
  test('private', () => {
    for (const p of ['/', '/round/abc', '/round/demo-x', '/round/demo-wolf/x', '/round/abc/complete']) expect(isPublicRoute(p)).toBe(false);
  });
});
