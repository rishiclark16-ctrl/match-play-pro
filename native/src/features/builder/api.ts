/** Supabase calls for the AI Game Builder, same tables and function as the web hooks
 *  (src/hooks/usePersonalGameFormats.ts, useHouseGame.ts, lib/houseGame/parseDescription.ts). */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ActivePrimitive, HouseGame, ParsedPrimitive, PersonalGameFormat } from '@/types/houseGame';
import { logger } from '@/lib/logger';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any>;
type Row = Record<string, unknown>;

export function toFormat(r: Row): PersonalGameFormat {
  return {
    id: String(r.id), ownerId: String(r.owner_id), name: String(r.name ?? ''), description: String(r.description ?? ''),
    activePrimitives: (r.active_primitives as ActivePrimitive[]) ?? [], isPublic: !!r.is_public,
    version: Number(r.version ?? 1), createdAt: String(r.created_at ?? ''), updatedAt: String(r.updated_at ?? ''),
  };
}

export function toHouseGame(r: Row): HouseGame {
  return {
    id: String(r.id), groupId: String(r.group_id), ownerId: String(r.owner_id), name: String(r.name ?? ''),
    description: String(r.description ?? ''), activePrimitives: (r.active_primitives as ActivePrimitive[]) ?? [],
    version: Number(r.version ?? 1), createdAt: String(r.created_at ?? ''), updatedAt: String(r.updated_at ?? ''),
  };
}

/** null = failed (network/server); [] = nothing found. */
export async function parseDescription(db: Db, description: string): Promise<ParsedPrimitive[] | null> {
  try {
    const { data, error } = await db.functions.invoke('parse-house-game', { body: { description } });
    if (error) throw error;
    return Array.isArray(data?.primitives) ? (data.primitives as ParsedPrimitive[]) : [];
  } catch (e) {
    logger.error('parse-house-game failed', { error: String(e) });
    return null;
  }
}

export async function loadFormats(db: Db, userId: string): Promise<PersonalGameFormat[]> {
  const { data, error } = await db.from('personal_game_formats').select('*').eq('owner_id', userId).order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(toFormat);
}

export interface SaveInput { name: string; description: string; activePrimitives: ActivePrimitive[] }

/** Insert (no id) or update; returns the format id, or null on failure. */
export async function saveFormat(db: Db, userId: string, input: SaveInput & { id?: string; version?: number }): Promise<string | null> {
  if (input.id) {
    const { error } = await db.from('personal_game_formats')
      .update({ name: input.name, description: input.description, active_primitives: input.activePrimitives, version: (input.version ?? 0) + 1 })
      .eq('id', input.id).eq('owner_id', userId);
    return error ? null : input.id;
  }
  const { data, error } = await db.from('personal_game_formats')
    .insert({ owner_id: userId, name: input.name, description: input.description, active_primitives: input.activePrimitives, is_public: false })
    .select().single();
  return error || !data ? null : String((data as Row).id);
}

export async function deleteFormat(db: Db, userId: string, id: string): Promise<boolean> {
  const { error } = await db.from('personal_game_formats').delete().eq('id', id).eq('owner_id', userId);
  return !error;
}

export async function setFormatPublic(db: Db, userId: string, id: string, isPublic: boolean): Promise<boolean> {
  const { error } = await db.from('personal_game_formats').update({ is_public: isPublic }).eq('id', id).eq('owner_id', userId);
  return !error;
}

/** Copy a format (mine, or a public one) into My games. Web cloneFormat: the copy is private. */
export async function cloneFormat(db: Db, userId: string, sourceId: string): Promise<string | null> {
  const { data: src, error } = await db.from('personal_game_formats').select('*').eq('id', sourceId).single();
  if (error || !src) return null;
  const f = toFormat(src as Row);
  return saveFormat(db, userId, { name: f.name, description: f.description, activePrimitives: f.activePrimitives });
}

export interface GroupFormat { assignmentId: string; format: PersonalGameFormat }

/** The format assigned to a group (one per group), as web useGroupFormats. */
export async function loadGroupFormat(db: Db, groupId: string): Promise<GroupFormat | null> {
  const { data, error } = await db.from('group_format_assignments')
    .select('id, format_id, personal_game_formats ( id, owner_id, name, description, active_primitives, is_public, version, created_at, updated_at )')
    .eq('group_id', groupId).maybeSingle();
  if (error) throw error;
  const row = data as Row | null;
  const f = row?.personal_game_formats as Row | null | undefined;
  return row && f ? { assignmentId: String(row.id), format: toFormat(f) } : null;
}

/** Group owner only (RLS). */
export async function assignGroupFormat(db: Db, userId: string, groupId: string, formatId: string): Promise<boolean> {
  const { error } = await db.from('group_format_assignments')
    .upsert({ group_id: groupId, format_id: formatId, assigned_by: userId }, { onConflict: 'group_id' });
  return !error;
}

export async function removeGroupFormat(db: Db, assignmentId: string): Promise<boolean> {
  const { error } = await db.from('group_format_assignments').delete().eq('id', assignmentId);
  return !error;
}

export async function loadHouseGame(db: Db, groupId: string): Promise<HouseGame | null> {
  const { data, error } = await db.from('house_games').select('*').eq('group_id', groupId).maybeSingle();
  if (error) throw error;
  return data ? toHouseGame(data as Row) : null;
}

/** Upsert on group_id, like the web. */
export async function saveHouseGame(db: Db, userId: string, groupId: string, input: SaveInput, prevVersion = 0): Promise<boolean> {
  const { error } = await db.from('house_games').upsert({
    group_id: groupId, owner_id: userId, name: input.name, description: input.description,
    active_primitives: input.activePrimitives, version: prevVersion + 1,
  }, { onConflict: 'group_id' }).select().single();
  return !error;
}
