/**
 * The group tab: port of src/hooks/useGroupLedger.ts, ledgerHelpers.ts and PlayerLedgerSheet's head to head.
 *
 * One deliberate difference from the web: there, a recorded payment moves the payer DOWN and the
 * receiver UP, so settling a debt doubles it. Here the payer goes up and the receiver down, which is
 * what "Settle all" promises (balances to zero).
 */
import type { SupabaseClient } from '@supabase/supabase-js';

export interface Entry { id: string; roundId: string; profileId: string; amount: number; games: Record<string, number>; courseName: string | null; date: string }
export interface Payment { from: string; to: string; amount: number }
export interface Balance { profileId: string; name: string; net: number; rounds: number }
export interface RoundLine { roundId: string; courseName: string; date: string; lines: { profileId: string; name: string; amount: number }[] }
export interface Tab { balances: Balance[]; entries: Entry[]; history: RoundLine[] }

const cents = (n: number) => Math.round(n * 100) / 100;

export function balancesOf(entries: Pick<Entry, 'profileId' | 'amount'>[], payments: Payment[], names: Record<string, string>): Balance[] {
  const map = new Map<string, Balance>();
  const get = (id: string) => {
    let b = map.get(id);
    if (!b) map.set(id, (b = { profileId: id, name: names[id] ?? 'Unknown', net: 0, rounds: 0 }));
    return b;
  };
  for (const e of entries) { const b = get(e.profileId); b.net += e.amount; b.rounds += 1; }
  for (const p of payments) { get(p.from).net += p.amount; get(p.to).net -= p.amount; }
  return [...map.values()].map((b) => ({ ...b, net: cents(b.net) })).sort((a, b) => b.net - a.net);
}

export function roundHistory(entries: Entry[], names: Record<string, string>): RoundLine[] {
  const map = new Map<string, RoundLine>();
  for (const e of entries) {
    let r = map.get(e.roundId);
    if (!r) map.set(e.roundId, (r = { roundId: e.roundId, courseName: e.courseName ?? 'Round', date: e.date, lines: [] }));
    r.lines.push({ profileId: e.profileId, name: names[e.profileId] ?? 'Unknown', amount: e.amount });
  }
  return [...map.values()].sort((a, b) => b.date.localeCompare(a.date))
    .map((r) => ({ ...r, lines: r.lines.sort((a, b) => b.amount - a.amount) }));
}

/** Fewest payments that zero every balance. */
export function minimumSettlements(balances: Balance[]): Payment[] {
  const debtors = balances.filter((b) => b.net < 0).map((b) => ({ id: b.profileId, left: -b.net })).sort((a, b) => b.left - a.left);
  const creditors = balances.filter((b) => b.net > 0).map((b) => ({ id: b.profileId, left: b.net })).sort((a, b) => b.left - a.left);
  const out: Payment[] = [];
  let d = 0, c = 0;
  while (d < debtors.length && c < creditors.length) {
    const amount = Math.min(debtors[d].left, creditors[c].left);
    if (amount > 0.005) out.push({ from: debtors[d].id, to: creditors[c].id, amount: cents(amount) });
    debtors[d].left -= amount;
    creditors[c].left -= amount;
    if (debtors[d].left < 0.005) d++;
    if (creditors[c].left < 0.005) c++;
  }
  return out;
}

/** Wins, losses and money for `focus` in rounds both played, counting only rounds where one was up and the other down. */
export function headToHead(entries: Entry[], focus: string, other: string): { wins: number; losses: number; net: number } {
  const theirs = new Map(entries.filter((e) => e.profileId === other).map((e) => [e.roundId, e.amount]));
  let wins = 0, losses = 0, net = 0;
  for (const e of entries) {
    if (e.profileId !== focus) continue;
    const o = theirs.get(e.roundId);
    if (o === undefined) continue;
    if (e.amount > 0 && o < 0) { wins++; net += e.amount; }
    else if (e.amount < 0 && o > 0) { losses++; net += e.amount; }
  }
  return { wins, losses, net: cents(net) };
}

/** Throws on failure. */
export async function loadTab(client: SupabaseClient, groupId: string): Promise<Tab> {
  const [e, s] = await Promise.all([
    client.from('group_ledger_entries').select('id, round_id, profile_id, amount, game_breakdown, created_at, rounds(course_name, created_at)').eq('group_id', groupId),
    client.from('group_settlements').select('from_profile_id, to_profile_id, amount').eq('group_id', groupId),
  ]);
  if (e.error) throw e.error;
  if (s.error) throw s.error;
  type E = { id: string; round_id: string; profile_id: string; amount: number; game_breakdown: Record<string, number> | null; created_at: string; rounds: { course_name?: string | null; created_at?: string | null } | null };
  type S = { from_profile_id: string; to_profile_id: string; amount: number };
  const entries: Entry[] = ((e.data ?? []) as unknown as E[]).map((x) => ({
    id: x.id, roundId: x.round_id, profileId: x.profile_id, amount: Number(x.amount), games: x.game_breakdown ?? {},
    courseName: x.rounds?.course_name ?? null, date: x.rounds?.created_at ?? x.created_at,
  }));
  const payments: Payment[] = ((s.data ?? []) as S[]).map((x) => ({ from: x.from_profile_id, to: x.to_profile_id, amount: Number(x.amount) }));
  const ids = [...new Set([...entries.map((x) => x.profileId), ...payments.flatMap((p) => [p.from, p.to])])];
  const names: Record<string, string> = {};
  if (ids.length) {
    const { data } = await client.from('profiles').select('id, full_name').in('id', ids);
    for (const p of (data ?? []) as { id: string; full_name: string | null }[]) names[p.id] = p.full_name ?? 'Unknown';
  }
  return { balances: balancesOf(entries, payments, names), entries, history: roundHistory(entries, names) };
}

export type PayMethod = 'venmo' | 'cashapp' | 'cash';

export async function recordSettlement(client: SupabaseClient, groupId: string, p: Payment, method: PayMethod): Promise<boolean> {
  const { error } = await client.from('group_settlements').insert({
    group_id: groupId, from_profile_id: p.from, to_profile_id: p.to, amount: p.amount, method, note: null, settled_at: new Date().toISOString(),
  });
  return !error;
}

/** The same links as the web's settle sheet. */
export function payUrl(method: PayMethod, toName: string, amount: number): string | null {
  if (method === 'venmo') return `venmo://paycharge?txn=pay&recipients=${encodeURIComponent(toName)}&amount=${amount.toFixed(2)}&note=${encodeURIComponent(`Golf – ${toName}`)}`;
  return method === 'cashapp' ? 'cashapp://pay' : null;
}
