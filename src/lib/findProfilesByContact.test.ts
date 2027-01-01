import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
import { findProfilesByContact } from './findProfilesByContact';

describe('findProfilesByContact', () => {
  beforeEach(() => { rpc.mockReset(); rpc.mockResolvedValue({ data: [{ id: 'p' }], error: null }); });

  it('makes no call when there is nothing to look up', async () => {
    expect(await findProfilesByContact([], [])).toEqual([]);
    expect(rpc).not.toHaveBeenCalled();
  });
  it('splits a large address book so the server accepts it, and keeps every match', async () => {
    const phones = Array.from({ length: 1201 }, (_, i) => `555${i}`);
    expect(await findProfilesByContact(['a@b.c'], phones)).toHaveLength(3);
    const sent = rpc.mock.calls.map(c => c[1]);
    expect(sent.flatMap(a => a.p_phones)).toEqual(phones);
    expect(sent.flatMap(a => a.p_emails)).toEqual(['a@b.c']);
    expect(Math.max(...sent.map(a => a.p_phones.length))).toBeLessThanOrEqual(500);
  });
  it('reports a failed lookup instead of claiming nobody was found', async () => {
    rpc.mockResolvedValue({ data: null, error: new Error('down') });
    await expect(findProfilesByContact(['a@b.c'], [])).rejects.toThrow('down');
  });
});
