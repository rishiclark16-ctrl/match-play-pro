import { describe, it, expect } from 'vitest';
import { friendlyAuthError, isNetworkAuthError, storedSessionUser, CANT_REACH } from './authErrors';

describe('auth errors a golfer can act on', () => {
  it('says the server is unreachable for network and server failures', () => {
    expect(friendlyAuthError(new TypeError('Failed to fetch'))).toBe(CANT_REACH);
    expect(friendlyAuthError(new TypeError('Load failed'))).toBe(CANT_REACH); // Safari / iOS
    expect(friendlyAuthError({ name: 'AuthRetryableFetchError', message: '', status: 0 })).toBe(CANT_REACH);
    expect(friendlyAuthError({ message: 'upstream', status: 503 })).toBe(CANT_REACH);
    expect(friendlyAuthError({ name: 'AbortError', message: 'The operation was aborted' })).toBe(CANT_REACH);
  });
  it('keeps real credential errors', () => {
    expect(isNetworkAuthError({ message: 'Invalid login credentials', status: 400 })).toBe(false);
    expect(friendlyAuthError({ message: 'Invalid login credentials', status: 400 })).toBe('Invalid email or password');
    expect(friendlyAuthError({ message: 'User already registered', status: 422 })).toMatch(/already registered/);
  });
});

describe('storedSessionUser', () => {
  const store = (entries: Record<string, string>) => ({
    length: Object.keys(entries).length,
    key: (i: number) => Object.keys(entries)[i] ?? null,
    getItem: (k: string) => entries[k] ?? null,
  });
  it('reads the user from the saved Supabase session', () => {
    const s = store({ other: 'x', 'sb-abc-auth-token': JSON.stringify({ access_token: 't', user: { id: 'u1' } }) });
    expect(storedSessionUser<{ id: string }>(s)?.id).toBe('u1');
  });
  it('is null when nothing is saved or it is unreadable', () => {
    expect(storedSessionUser(store({}))).toBeNull();
    expect(storedSessionUser(store({ 'sb-abc-auth-token': '{not json' }))).toBeNull();
  });
});
