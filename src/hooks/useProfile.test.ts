import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const user = { id: 'me', email: 'me@test.com', user_metadata: {} };
const writes: { table: string; row: Record<string, unknown> }[] = [];
let contact: { data: unknown; error: unknown };

vi.mock('./useAuth', () => ({ useAuth: () => ({ user }) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      const publicRow = { id: 'me', full_name: 'Me', email: null, phone: null };
      let written: Record<string, unknown> = {};
      const write = (row: Record<string, unknown>) => { written = row; writes.push({ table, row }); return q; };
      const q = {
        select: () => q,
        eq: () => q,
        update: write,
        upsert: write,
        maybeSingle: async () => contact,
        single: async () => ({
          data: table === 'profiles' ? { ...publicRow, ...written } : { email: 'me@test.com', phone: null, ...written },
          error: null,
        }),
      };
      return q;
    },
  },
}));
import { useProfile } from './useProfile';

async function load() {
  const hook = renderHook(() => useProfile());
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return hook;
}

describe('useProfile: private contact details', () => {
  beforeEach(() => {
    writes.length = 0;
    contact = { data: { email: 'me@test.com', phone: '4155550100' }, error: null };
  });

  it('shows your own email and phone from the private table', async () => {
    const { result } = await load();
    expect(result.current.profile).toMatchObject({ full_name: 'Me', email: 'me@test.com', phone: '4155550100' });
  });

  it('never writes email or phone to the public profile', async () => {
    const { result } = await load();
    await act(async () => { expect(await result.current.updateProfile({ full_name: 'New', email: 'me@test.com', phone: '4155550199' })).toBe(true); });
    expect(writes.find(w => w.table === 'profiles')!.row).not.toHaveProperty('phone');
    expect(writes.find(w => w.table === 'profiles')!.row).not.toHaveProperty('email');
    expect(writes.find(w => w.table === 'profile_contacts')!.row).toEqual({ profile_id: 'me', phone: '4155550199' });
    expect(result.current.profile).toMatchObject({ full_name: 'New', phone: '4155550199' });
  });

  it('never shows blank details when they failed to load (the form would save the blanks)', async () => {
    contact = { data: null, error: new Error('offline') };
    const { result } = await load();
    expect(result.current.profile).toBeNull();
    expect(result.current.error).toBe('Failed to load profile');
  });
});
