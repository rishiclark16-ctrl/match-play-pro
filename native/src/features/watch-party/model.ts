/** Watch-party rows and rules, pure (mirrors src/hooks/useWatchParty*.ts). */
import type { Player, Round, Score } from '../../engine';

export interface ChatMessage {
  id: string; authorId: string; authorName: string; body: string;
  isPostReveal: boolean; isPlayer: boolean; createdAt: string;
}
export const BODY_MAX = 500;

export function mapMessages(rows: unknown): ChatMessage[] {
  return ((rows ?? []) as Record<string, unknown>[]).map(r => ({
    id: String(r.id), authorId: String(r.author_id), authorName: (r.author_name as string | null) ?? 'Unknown',
    body: String(r.body ?? ''), isPostReveal: !!r.is_post_reveal, isPlayer: !!r.is_player, createdAt: String(r.created_at ?? ''),
  }));
}

/** Web rule: friends of a player who aren't playing may join; players get in once the round is over. */
export function eligibility(a: { friend: boolean; isPlayer: boolean; complete: boolean }): boolean {
  return (a.friend && !a.isPlayer) || (a.isPlayer && a.complete);
}
export const canView = (a: { eligible: boolean; complete: boolean }) => a.eligible || a.complete;

const GAP_MS = 5 * 60 * 1000;
export interface ChatRow extends ChatMessage { self: boolean; showSender: boolean; time: string | null; divider: string | null }

/** Sender names and times group messages; "During / After the round" dividers like the web. */
export function chatRows(messages: ChatMessage[], userId: string | null): ChatRow[] {
  const reveal = messages.findIndex(m => m.isPostReveal);
  return messages.map((m, i) => {
    const prev = messages[i - 1];
    const gap = !prev || new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() > GAP_MS;
    const divider = reveal > 0 && i === 0 ? 'During the round' : reveal === i && i > 0 ? 'After the round' : null;
    const d = new Date(m.createdAt);
    return {
      ...m, self: m.authorId === userId, showSender: gap || prev?.authorId !== m.authorId, divider,
      time: gap && !Number.isNaN(d.getTime()) ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : null,
    };
  });
}

export interface WatchScore { id: string; name: string; strokes: number; thru: number; toPar: number }
export function watchScores(round: Round, players: Player[], scores: Score[]): { rows: WatchScore[]; currentHole: number } {
  const par = new Map(round.holeInfo.map(h => [h.number, h.par]));
  const rows = players.map(p => {
    const mine = scores.filter(s => s.playerId === p.id);
    const strokes = mine.reduce((a, s) => a + s.strokes, 0);
    const toPar = mine.reduce((a, s) => a + s.strokes - (par.get(s.holeNumber) ?? 4), 0);
    return { id: p.id, name: p.name, strokes, thru: mine.length, toPar };
  });
  return { rows, currentHole: scores.reduce((m, s) => Math.max(m, s.holeNumber), 0) };
}
