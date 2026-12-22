import { describe, expect, test } from 'bun:test';
import { gateRedirect, isPublicRoute } from './publicRoutes';

describe('isPublicRoute', () => {
  test('public', () => {
    for (const p of ['/engine-check', '/round/demo', '/sign-in', '/dev/ui', '/round/demo/', '/round/demo-wolf', '/round/demo/complete', '/join', '/join/FARE42', '/privacy-policy', '/terms-of-service', '/support/']) expect(isPublicRoute(p)).toBe(true);
  });
  test('private', () => {
    for (const p of ['/', '/round/abc', '/round/demo-x', '/round/demo-wolf/x', '/round/abc/complete', '/onboarding']) expect(isPublicRoute(p)).toBe(false);
  });
});

describe('gateRedirect', () => {
  const at = (status: 'loading' | 'signed_in' | 'signed_out', pathname: string, needsOnboarding = false) => gateRedirect({ status, pathname, needsOnboarding });
  test('signed out', () => {
    expect(at('signed_out', '/')).toBe('/sign-in');
    expect(at('signed_out', '/onboarding')).toBe('/sign-in');
    expect(at('signed_out', '/sign-in')).toBeNull();
    expect(at('signed_out', '/support')).toBeNull();
    expect(at('loading', '/')).toBeNull();
  });
  test('signed in', () => {
    expect(at('signed_in', '/sign-in')).toBe('/');
    expect(at('signed_in', '/sign-in', true)).toBe('/');
    expect(at('signed_in', '/', true)).toBe('/onboarding');
    expect(at('signed_in', '/round/abc', true)).toBe('/onboarding');
    expect(at('signed_in', '/onboarding', true)).toBeNull();
    expect(at('signed_in', '/join', true)).toBeNull();
    expect(at('signed_in', '/privacy-policy', true)).toBeNull();
    expect(at('signed_in', '/')).toBeNull();
  });
});
