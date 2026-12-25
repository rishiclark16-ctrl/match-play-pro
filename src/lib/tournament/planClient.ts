import { supabase } from '@/integrations/supabase/client';
import { readConfig } from './config';
import { parseTournament, type TournamentDraft } from './parse';

/**
 * Asks the AI planner (edge function plan-tournament) for a draft; falls back to
 * the offline parser after 12 s or on any error. `ai` says which one answered.
 */
export async function planTournament(text: string): Promise<{ draft: TournamentDraft; ai: boolean }> {
  try {
    const call = supabase.functions.invoke('plan-tournament', { body: { text } });
    const timeout = new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 12_000));
    const { data, error } = await Promise.race([call, timeout]);
    if (error || !data?.draft) throw error ?? new Error('no draft');
    const d = data.draft;
    const format = ['net', 'gross', 'stableford'].includes(d.format) ? d.format : 'net';
    return {
      ai: true,
      draft: {
        name: typeof d.name === 'string' && d.name.trim() ? d.name.trim().slice(0, 80) : null,
        format,
        entryFee: Math.max(0, Math.min(10000, Number(d.entryFee) || 0)),
        fieldSize: Number(d.fieldSize) > 0 ? Math.min(300, Number(d.fieldSize)) : null,
        config: readConfig(d.config),
        notes: Array.isArray(d.notes) ? d.notes.filter((n: unknown) => typeof n === 'string').slice(0, 8) : [],
      },
    };
  } catch {
    return { draft: parseTournament(text), ai: false };
  }
}
