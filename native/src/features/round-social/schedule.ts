/**
 * "Schedule a round": what web's CreateUpcomingSheet writes (keep in step): a
 * pending round with a tee time, the creator and each invited friend as players.
 * Pure: the client is passed in.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { generateJoinCode } from '@/types/golf';
import type { CourseDetails } from '@/lib/roundPlan/buildDraft';

export const DAYS_AHEAD = 30;
export const HOURS = Array.from({ length: 15 }, (_, i) => i + 5); // 5 AM to 7 PM
export const MINUTES = [0, 10, 20, 30, 40, 50];

export function teeDays(now = new Date()): Date[] {
  return Array.from({ length: DAYS_AHEAD }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + i));
}
export const teeAt = (day: Date, hour: number, minute: number) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute);
export const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;

/** First men's tee (else women's), as the web does; 18 par 4s without a course card. */
export function scheduleCard(details: CourseDetails | null) {
  const tee = (details?.tees?.male?.length ? details.tees.male : details?.tees?.female ?? [])[0];
  const holeInfo = tee?.holes?.length
    ? tee.holes.map((h, i) => ({ number: i + 1, par: h.par, handicap: h.handicap, yardage: h.yardage }))
    : Array.from({ length: 18 }, (_, i) => ({ number: i + 1, par: 4 }));
  return { holeInfo, rating: tee?.course_rating ?? null, slope: tee?.slope_rating ?? null };
}

export interface Invitee { id: string; name: string; handicap: number | null }
export interface ScheduleInput {
  courseName: string; courseId: string | null; details: CourseDetails | null; teeTime: Date;
  me: Invitee; friends: Invitee[];
}

export async function scheduleRound(client: SupabaseClient, input: ScheduleInput, now = new Date()): Promise<{ success: boolean; error?: string }> {
  if (!input.courseName.trim()) return { success: false, error: 'Pick a course first.' };
  if (input.teeTime.getTime() <= now.getTime()) return { success: false, error: 'That tee time has passed.' };
  const failed = { success: false, error: "Couldn't schedule the round. Check your connection and try again." };
  const card = scheduleCard(input.details);
  try {
    const { data, error } = await client.from('rounds').insert({
      course_name: input.courseName.trim(), course_id: input.courseId, created_by: input.me.id, status: 'pending',
      holes: 18, join_code: generateJoinCode(), hole_info: card.holeInfo, games: [],
      rating: card.rating, slope: card.slope, tee_time: input.teeTime.toISOString(),
    }).select('id').single();
    if (error || !data) return failed;
    const roundId = (data as { id: string }).id;
    const players = [input.me, ...input.friends].map((p, i) => ({
      round_id: roundId, profile_id: p.id, name: p.name, handicap: p.handicap, order_index: i,
    }));
    const added = await client.from('players').insert(players);
    if (added.error) {
      await client.from('rounds').delete().eq('id', roundId); // no half-made rounds
      return failed;
    }
    return { success: true };
  } catch {
    return failed;
  }
}
