/**
 * "Add to group tab". Port of src/hooks/useAddToTab.ts, useRoundLedgerSync.ts and the
 * owned-groups query in useGroups.ts (all trapped in web hooks): keep in step.
 * The Supabase client is passed in so bun tests can run this. Nothing here throws.
 */
import { buildLedgerEntries, type NetSettlement } from './engineBits';
import type { Player } from '../../engine';

export interface TabGroup { id: string; name: string; members: number }
export type AddToTabResult = { ok: true; message: string } | { ok: false; error: string };

type Rows<T> = PromiseLike<{ data: T | null; error: unknown }>;
/** The few calls made here; the real client satisfies it. */
export interface TabClient {
  from: (table: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
  functions: { invoke: (name: string, opts: { body: Record<string, unknown> }) => PromiseLike<unknown> };
}

/** Groups the golfer owns, newest first. [] on any failure (the button then stays hidden). */
export async function loadTabGroups(client: TabClient, userId: string): Promise<TabGroup[]> {
  try {
    const { data: groups, error } = await (client.from('golf_groups')
      .select('id, name').eq('owner_id', userId).order('created_at', { ascending: false }) as Rows<{ id: string; name: string }[]>);
    if (error || !groups?.length) return [];
    const { data: members } = await (client.from('group_members')
      .select('group_id').in('group_id', groups.map(g => g.id)) as Rows<{ group_id: string }[]>);
    return groups.map(g => ({ id: g.id, name: g.name, members: (members ?? []).filter(m => m.group_id === g.id).length }));
  } catch {
    return [];
  }
}

export async function addRoundToTab(client: TabClient, args: {
  roundId: string;
  groupId: string;
  courseName: string;
  settlements: NetSettlement[];
  players: Player[];
}): Promise<AddToTabResult> {
  const failed: AddToTabResult = { ok: false, error: 'Failed to add to tab. Try again.' };
  try {
    // The native Round has no createdBy, so read the host here.
    const { data: row, error: hostError } = await (client.from('rounds')
      .select('created_by').eq('id', args.roundId).maybeSingle() as Rows<{ created_by: string | null }>);
    if (hostError) return failed;

    // Guests' balances go to the round's host so the tab sums to zero; ghost money stays off.
    const built = buildLedgerEntries(args.settlements, args.players, row?.created_by ?? null);
    if (built.ok === false) return { ok: false, error: built.error };
    const { entries, guestNames, ghostPot } = built;

    const { error } = await (client.from('group_ledger_entries').upsert(
      entries.map(e => ({
        group_id: args.groupId, round_id: args.roundId, profile_id: e.profileId,
        amount: e.amount, game_breakdown: e.gameBreakdown,
      })),
      { onConflict: 'group_id,round_id,profile_id' },
    ) as Rows<unknown>);
    if (error) return failed;

    const owing = entries.filter(e => e.amount < 0).map(e => e.profileId);
    if (owing.length) {
      // Push is never critical and never waited on.
      Promise.resolve(client.functions.invoke('send-push', { body: {
        profileIds: owing, title: 'Tab updated ⛳', body: `${args.courseName || 'A round'} was added to your group tab`,
        data: { route: '/groups' }, type: 'tabAddedTo',
      } })).catch(() => {});
    }

    const notes = [
      guestNames.length ? `${guestNames.join(', ')}'s balance is on the host` : null,
      ghostPot > 0 ? `the $${ghostPot.toFixed(2)} ghost pot isn't on the tab` : null,
    ].filter(Boolean);
    return { ok: true, message: notes.length ? `Round added to group tab. ${notes.join('; ')}.` : 'Round added to group tab.' };
  } catch {
    return failed;
  }
}
