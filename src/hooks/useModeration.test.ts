import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
// spyOn (not vi.mock) for shared modules, so nothing leaks into other test files.
import * as authModule from '@/hooks/useAuth';
import * as posthogModule from '@/lib/posthog';
import { useModeration, useBlockedUsers, withoutBlocked, __resetBlockStoreForTests, __setModerationClientForTests } from './useModeration';

// The hook reads Supabase through a test seam: other test files replace the client
// module with their own stand-ins (bun shares module mocks), so spying on it is unreliable.
type FromImpl = (table: string) => unknown;
function setFrom(impl: FromImpl) {
  __setModerationClientForTests({ from: impl } as unknown as Parameters<typeof __setModerationClientForTests>[0]);
}

const ME = 'me-1';
const JACK = 'jack-2';

type Result = { data?: unknown; error: unknown };

/** A chainable PostgREST stand-in: every filter returns itself; awaiting resolves `result`. */
function chain(result: Result, calls: Record<string, unknown[][]> = {}) {
  const record = (name: string) => (...args: unknown[]) => {
    (calls[name] ??= []).push(args);
    return builder;
  };
  const builder: Record<string, unknown> = {
    select: record('select'),
    eq: record('eq'),
    or: record('or'),
    delete: record('delete'),
    insert: record('insert'),
    then: (resolve: (r: Result) => unknown, reject?: (e: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  };
  return builder;
}

interface Tables {
  user_blocks?: Result | (() => Result);
  content_reports?: Result;
  friendships?: Result;
}

let calls: Record<string, Record<string, unknown[][]>>;
let captureSpy: ReturnType<typeof vi.fn>;

function mockTables(tables: Tables) {
  calls = {};
  setFrom(((table: string) => {
    const t = tables[table as keyof Tables];
    const result = typeof t === 'function' ? t() : t ?? { data: [], error: null };
    calls[table] ??= {};
    return chain(result, calls[table]);
  }));
}

beforeEach(() => {
  __resetBlockStoreForTests();
  vi.spyOn(authModule, 'useAuth').mockReturnValue({ user: { id: ME } } as unknown as ReturnType<typeof authModule.useAuth>);
  captureSpy = vi.fn();
  vi.spyOn(posthogModule, 'capture').mockImplementation(captureSpy as unknown as typeof posthogModule.capture);
});

afterEach(() => {
  vi.restoreAllMocks();
  __setModerationClientForTests(null);
  __resetBlockStoreForTests();
});

describe('useModeration.report', () => {
  it('files a report and records only the type and reason', async () => {
    mockTables({ content_reports: { error: null } });
    const { result } = renderHook(() => useModeration());

    let res: Awaited<ReturnType<typeof result.current.report>> | undefined;
    await act(async () => {
      res = await result.current.report({
        targetType: 'watch_party_message',
        targetId: 'msg-9',
        targetUserId: JACK,
        reason: 'harassment',
        details: '  rude  ',
      });
    });

    expect(res).toEqual({ success: true });
    expect(calls.content_reports.insert[0][0]).toEqual({
      reporter_id: ME,
      target_type: 'watch_party_message',
      target_id: 'msg-9',
      target_user_id: JACK,
      reason: 'harassment',
      details: 'rude',
    });
    expect(captureSpy).toHaveBeenCalledWith('content_reported', { target_type: 'watch_party_message', reason: 'harassment' });
  });

  it('treats a duplicate report as success', async () => {
    mockTables({ content_reports: { error: { code: '23505', message: 'duplicate key' } } });
    const { result } = renderHook(() => useModeration());

    let res: Awaited<ReturnType<typeof result.current.report>> | undefined;
    await act(async () => {
      res = await result.current.report({ targetType: 'profile', targetId: JACK, reason: 'spam' });
    });

    expect(res).toEqual({ success: true, alreadyReported: true });
  });

  it('returns an error (never throws) when the insert fails', async () => {
    mockTables({ content_reports: { error: { code: '42501', message: 'denied' } } });
    const { result } = renderHook(() => useModeration());

    let res: Awaited<ReturnType<typeof result.current.report>> | undefined;
    await act(async () => {
      res = await result.current.report({ targetType: 'round_comment', targetId: 'c1', reason: 'other' });
    });

    expect(res?.success).toBe(false);
    expect(res?.error).toMatch(/couldn't send your report/i);
    expect(captureSpy).not.toHaveBeenCalledWith('content_reported', expect.anything());
  });

  it('returns an error (never throws) when the network call throws', async () => {
    setFrom((() => { throw new Error('offline'); }));
    const { result } = renderHook(() => useModeration());

    let res: Awaited<ReturnType<typeof result.current.report>> | undefined;
    await act(async () => {
      res = await result.current.report({ targetType: 'feed_round', targetId: 'r1', reason: 'violence' });
    });
    expect(res?.success).toBe(false);
  });

  it('caps details at 500 characters', async () => {
    mockTables({ content_reports: { error: null } });
    const { result } = renderHook(() => useModeration());
    await act(async () => {
      await result.current.report({ targetType: 'profile', targetId: JACK, reason: 'other', details: 'x'.repeat(900) });
    });
    expect((calls.content_reports.insert[0][0] as { details: string }).details).toHaveLength(500);
  });
});

describe('useModeration.block / unblock', () => {
  it('blocks, removes the friendship and updates every consumer', async () => {
    mockTables({ user_blocks: { data: [], error: null }, friendships: { error: null } });
    const { result } = renderHook(() => ({ mod: useModeration(), view: useBlockedUsers() }));
    await waitFor(() => expect(calls.user_blocks?.select).toBeDefined());

    let res: Awaited<ReturnType<typeof result.current.mod.block>> | undefined;
    await act(async () => { res = await result.current.mod.block(JACK); });

    expect(res).toEqual({ success: true });
    expect(calls.user_blocks.insert[0][0]).toEqual({ blocker_id: ME, blocked_id: JACK });
    expect(calls.friendships.delete).toHaveLength(1);
    expect(String(calls.friendships.or[0][0])).toContain(`user_id.eq.${JACK}`);
    expect(result.current.mod.isBlocked(JACK)).toBe(true);
    expect(result.current.view.isBlocked(JACK)).toBe(true);
    expect(captureSpy).toHaveBeenCalledWith('user_blocked');

    await act(async () => { res = await result.current.mod.unblock(JACK); });
    expect(res).toEqual({ success: true });
    expect(calls.user_blocks.eq).toEqual(expect.arrayContaining([['blocker_id', ME], ['blocked_id', JACK]]));
    expect(result.current.view.isBlocked(JACK)).toBe(false);
  });

  it('still blocks when the friendship cleanup fails', async () => {
    mockTables({ user_blocks: { data: [], error: null }, friendships: { error: { message: 'nope' } } });
    const { result } = renderHook(() => useModeration());
    let res: Awaited<ReturnType<typeof result.current.block>> | undefined;
    await act(async () => { res = await result.current.block(JACK); });
    expect(res?.success).toBe(true);
    expect(result.current.isBlocked(JACK)).toBe(true);
  });

  it('a block that already exists is a success', async () => {
    let insertCount = 0;
    mockTables({
      user_blocks: () => (insertCount++ === 0 ? { data: [], error: null } : { error: { code: '23505' } }),
    });
    const { result } = renderHook(() => useModeration());
    await waitFor(() => expect(insertCount).toBeGreaterThan(0));
    let res: Awaited<ReturnType<typeof result.current.block>> | undefined;
    await act(async () => { res = await result.current.block(JACK); });
    expect(res?.success).toBe(true);
  });

  it('returns an error (never throws) when the block fails', async () => {
    let n = 0;
    mockTables({ user_blocks: () => (n++ === 0 ? { data: [], error: null } : { error: { code: '42501' } }) });
    const { result } = renderHook(() => useModeration());
    let res: Awaited<ReturnType<typeof result.current.block>> | undefined;
    await act(async () => { res = await result.current.block(JACK); });
    expect(res?.success).toBe(false);
    expect(res?.error).toMatch(/couldn't block/i);
    expect(result.current.isBlocked(JACK)).toBe(false);
  });

  it("can't block yourself", async () => {
    mockTables({});
    const { result } = renderHook(() => useModeration());
    let res: Awaited<ReturnType<typeof result.current.block>> | undefined;
    await act(async () => { res = await result.current.block(ME); });
    expect(res?.success).toBe(false);
  });

  it('loads the blocked list once and shares it', async () => {
    mockTables({ user_blocks: { data: [{ blocked_id: JACK }], error: null } });
    const a = renderHook(() => useBlockedUsers());
    const b = renderHook(() => useBlockedUsers());
    await waitFor(() => expect(a.result.current.isBlocked(JACK)).toBe(true));
    expect(b.result.current.isBlocked(JACK)).toBe(true);
    expect(calls.user_blocks.select).toHaveLength(1);
  });

  it('an error loading blocks leaves nobody blocked (no throw)', async () => {
    mockTables({ user_blocks: { data: null, error: { message: 'boom' } } });
    const { result } = renderHook(() => useBlockedUsers());
    await waitFor(() => expect(calls.user_blocks?.select).toBeDefined());
    expect(result.current.blockedIds.size).toBe(0);
  });
});

describe('withoutBlocked', () => {
  it('drops items by blocked authors and keeps the rest', () => {
    const items = [{ id: 1, a: JACK }, { id: 2, a: 'sam' }, { id: 3, a: null }];
    expect(withoutBlocked(items, new Set([JACK]), (i) => i.a).map((i) => i.id)).toEqual([2, 3]);
    expect(withoutBlocked(items, new Set(), (i) => i.a)).toBe(items);
  });
});
