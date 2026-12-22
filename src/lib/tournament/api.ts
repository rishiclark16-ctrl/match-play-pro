import { supabase } from '@/integrations/supabase/client';
import { generateJoinCode } from '@/types/golf';
import { transformPlayers, transformRounds, transformScores } from '@/lib/transformers';
import type { Player, Round, Score } from '@/types/golf';
import type { TournamentFormat } from './types';
import { readConfig, type TournamentConfig, type FinalResult } from './config';

/** The RPCs and table are newer than the generated Supabase types. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export interface Tournament {
  id: string;
  name: string;
  createdBy: string;
  format: TournamentFormat;
  entryFee: number;
  payouts: number[];
  joinCode: string;
  status: 'active' | 'complete';
  createdAt: string;
  config: TournamentConfig;
}

export interface TournamentBoard {
  tournament: Tournament;
  rounds: Round[];
  players: Player[];
  scores: Score[];
}

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** Paid places by field size: winner takes all up to 4, then 2, 3 or 4 places. */
export function defaultPayouts(fieldSize: number): number[] {
  if (fieldSize <= 4) return [1];
  if (fieldSize <= 8) return [0.6, 0.4];
  if (fieldSize <= 16) return [0.5, 0.3, 0.2];
  return [0.4, 0.3, 0.2, 0.1];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toTournament(row: any): Tournament {
  return {
    id: row.id,
    name: row.name,
    createdBy: row.created_by,
    format: row.format,
    entryFee: Number(row.entry_fee ?? 0),
    payouts: Array.isArray(row.payouts) ? row.payouts.map(Number) : [1],
    joinCode: row.join_code,
    status: row.status,
    createdAt: row.created_at ?? '',
    config: readConfig(row.settings),
  };
}

export async function createTournament(input: { name: string; format: TournamentFormat; entryFee: number; payouts: number[]; config?: TournamentConfig }): Promise<Result<Tournament>> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: 'Sign in first.' };
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await db.from('tournaments').insert({
      name: input.name.trim(),
      format: input.format,
      entry_fee: input.entryFee,
      payouts: input.payouts,
      settings: input.config ?? {},
      join_code: generateJoinCode(),
      created_by: auth.user.id,
    }).select().single();
    if (!error) return { ok: true, value: toTournament(data) };
    if (error.code !== '23505') return { ok: false, error: "Couldn't create the tournament. Try again." };
  }
  return { ok: false, error: "Couldn't create the tournament. Try again." };
}

export async function lookupTournament(code: string): Promise<Result<{ id: string; name: string }>> {
  const { data, error } = await db.rpc('lookup_tournament', { code });
  if (error) return { ok: false, error: "Couldn't reach MATCH. Try again." };
  const row = Array.isArray(data) ? data[0] : null;
  return row ? { ok: true, value: { id: row.id, name: row.name } } : { ok: false, error: 'No tournament with that code.' };
}

/** Puts one of your rounds (your group) into a tournament; code null takes it out. */
export async function setRoundTournament(roundId: string, code: string | null): Promise<Result<string | null>> {
  const { data, error } = await db.rpc('set_round_tournament', { p_round: roundId, code });
  if (error) {
    const msg = String(error.message ?? '');
    if (msg.includes('not your round')) return { ok: false, error: 'Only the person who set up the round can add it.' };
    if (msg.includes('not found')) return { ok: false, error: 'No tournament with that code.' };
    return { ok: false, error: "Couldn't add the round. Try again." };
  }
  return { ok: true, value: data ?? null };
}

export async function fetchTournamentBoard(id: string): Promise<TournamentBoard | null> {
  const { data, error } = await db.rpc('get_tournament_board', { t: id });
  if (error) throw error;
  if (!data?.tournament) return null;
  return {
    tournament: toTournament(data.tournament),
    rounds: transformRounds(data.rounds ?? []),
    players: transformPlayers(data.players ?? []),
    scores: transformScores(data.scores ?? []),
  };
}

/** The tournament a round belongs to, if any (kept out of the shared round transform the watch uses). */
export async function fetchRoundTournamentId(roundId: string): Promise<string | null> {
  const { data } = await db.from('rounds').select('tournament_id').eq('id', roundId).maybeSingle();
  return data?.tournament_id ?? null;
}

/** Tournaments the user created or plays in, newest first (RLS limits the rows to members). */
export async function fetchMyTournaments(limit = 20): Promise<Tournament[]> {
  const { data, error } = await db.from('tournaments').select('*').order('created_at', { ascending: false }).limit(limit);
  if (error) throw error;
  return (data ?? []).map(toTournament);
}

/** Organizer saves settings (contest winners, sides, pairings…). */
export async function saveTournamentConfig(id: string, config: TournamentConfig): Promise<Result<true>> {
  const { error } = await db.from('tournaments').update({ settings: config, updated_at: new Date().toISOString() }).eq('id', id).select('id').single();
  return error ? { ok: false, error: "Couldn't save. Only the organizer can change settings." } : { ok: true, value: true };
}

/** Organizer finishes the tournament; final standings are kept for seasons. */
export async function finishTournament(id: string, config: TournamentConfig, results: FinalResult[]): Promise<Result<true>> {
  const { error } = await db.from('tournaments').update({ status: 'complete', settings: { ...config, results }, updated_at: new Date().toISOString() }).eq('id', id).select('id').single();
  return error ? { ok: false, error: "Couldn't finish the tournament. Try again." } : { ok: true, value: true };
}

export interface TournamentPost { id: string; authorId: string; authorName: string; body: string; createdAt: string }

export async function fetchPosts(tournamentId: string): Promise<TournamentPost[]> {
  const { data, error } = await db.from('tournament_posts').select('*').eq('tournament_id', tournamentId).order('created_at', { ascending: false }).limit(100);
  if (error) throw error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data ?? []).map((r: any) => ({ id: r.id, authorId: r.author_id, authorName: r.author_name ?? '', body: r.body, createdAt: r.created_at }));
}

export async function addPost(tournamentId: string, body: string, authorName: string): Promise<Result<true>> {
  const text = body.trim().slice(0, 500);
  if (!text) return { ok: false, error: 'Write something first.' };
  const { error } = await db.from('tournament_posts').insert({ tournament_id: tournamentId, body: text, author_name: authorName.slice(0, 80) });
  return error ? { ok: false, error: "Couldn't post. Try again." } : { ok: true, value: true };
}

export async function deletePost(id: string): Promise<Result<true>> {
  const { error } = await db.from('tournament_posts').delete().eq('id', id);
  return error ? { ok: false, error: "Couldn't delete it." } : { ok: true, value: true };
}
