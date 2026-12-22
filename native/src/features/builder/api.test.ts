import { describe, expect, it, mock } from 'bun:test';
import * as shim from '../../shims/logger';

mock.module('../../../../src/lib/logger', () => shim);
mock.module('@/lib/logger', () => shim);
const { assignGroupFormat, cloneFormat, loadGroupFormat, setFormatPublic } = await import('./api');

/** Records the calls; each awaited query takes the next reply. */
function fake(...replies: { data?: unknown; error?: unknown }[]) {
  const calls: unknown[][] = [];
  const q: Record<string, unknown> = {};
  for (const op of ['select', 'insert', 'update', 'upsert', 'delete', 'eq', 'single', 'maybeSingle']) q[op] = (...a: unknown[]) => { calls.push([op, ...a]); return q; };
  q.then = (ok: (v: unknown) => unknown) => ok({ data: null, error: null, ...replies.shift() });
  return { db: { from: (t: string) => { calls.push(['from', t]); return q; } } as never, calls };
}
const row = { id: 'src', owner_id: 'them', name: 'Saturday', description: 'd', active_primitives: [{ id: 'format_nassau', value: null }], is_public: true, version: 3 };

describe('saved formats: share and copy', () => {
  it('a copy is mine and private', async () => {
    const { db, calls } = fake({ data: row }, { data: { id: 'copy' } });
    expect(await cloneFormat(db, 'me', 'src')).toBe('copy');
    expect(calls.find(c => c[0] === 'insert')![1]).toEqual({ owner_id: 'me', name: 'Saturday', description: 'd', active_primitives: row.active_primitives, is_public: false });
  });
  it('a source I cannot read copies nothing', async () => {
    const { db, calls } = fake({ error: { code: 'PGRST116' } });
    expect(await cloneFormat(db, 'me', 'src')).toBeNull();
    expect(calls.some(c => c[0] === 'insert')).toBe(false);
  });
  it('the public switch only touches is_public on my own row', async () => {
    const { db, calls } = fake({});
    expect(await setFormatPublic(db, 'me', 'f', true)).toBe(true);
    expect(calls).toEqual([['from', 'personal_game_formats'], ['update', { is_public: true }], ['eq', 'id', 'f'], ['eq', 'owner_id', 'me']]);
  });
  it('reads the assigned format; one that was made private reads as none', async () => {
    const a = fake({ data: { id: 'a1', personal_game_formats: row } });
    expect((await loadGroupFormat(a.db, 'g'))?.format.name).toBe('Saturday');
    expect(await loadGroupFormat(fake({ data: { id: 'a1', personal_game_formats: null } }).db, 'g')).toBeNull();
  });
  it('one format per group', async () => {
    const { db, calls } = fake({});
    expect(await assignGroupFormat(db, 'me', 'g', 'f')).toBe(true);
    expect(calls[1]).toEqual(['upsert', { group_id: 'g', format_id: 'f', assigned_by: 'me' }, { onConflict: 'group_id' }]);
  });
});
