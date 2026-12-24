/**
 * What the golfer sees for each thing said that wasn't set up.
 *
 * The planner (AI or offline) tags every item with a reason (UnsupportedReason).
 * This file turns that into one plain sentence and, where there is one, a fix:
 * describe the game, open the Game Builder, keep what's shown, say it again.
 * Conflicts and unclear requests are issues (the golfer looks before teeing off);
 * everything else is a note that never blocks the round.
 */
import { GOLF_GAMES, ROUND_TERMS } from '../../../supabase/functions/_shared/golfGames';
import type { DraftFix, DraftIssue, DraftNote, PlanUnsupported, RoundPlan, UnsupportedReason } from './types';
import { UNSUPPORTED_REASONS } from './types';

const escapeRe = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasPhrase = (text: string, phrase: string) =>
  new RegExp(String.raw`(?:^|[^a-z0-9])${escapeRe(phrase.toLowerCase())}s?(?:$|[^a-z0-9])`, 'i').test(text);

/** The catalogue game or round term a phrase names, if any. */
function lookup(said: string): { why: UnsupportedReason; note: string | null } | null {
  const text = said.toLowerCase();
  for (const t of ROUND_TERMS) {
    if (t.aliases.some(a => hasPhrase(text, a)) || text.includes(t.name.toLowerCase())) return { why: t.why, note: t.handling };
  }
  // Longest alias first, so "skins pot" isn't read as skins.
  const hits = GOLF_GAMES
    .flatMap(g => g.aliases.map(a => ({ g, a })))
    .filter(({ g, a }) => hasPhrase(text, a) || text.includes(g.name.toLowerCase()))
    .sort((x, y) => y.a.length - x.a.length);
  const g = hits[0]?.g;
  if (!g) return null;
  const s = g.support;
  if (s.status === 'side') return { why: 'side_bet', note: s.note ?? null };
  if (s.status === 'builder') return { why: 'game_builder', note: s.note ?? null };
  if (s.status === 'no') return { why: s.why ?? 'limit', note: s.note ?? null };
  return null;
}

/**
 * The reason for a phrase from an older server (plain strings) or the offline parser.
 * Anything the catalogue doesn't know is something MATCH can't do yet.
 */
export function classifyUnsupported(said: string): UnsupportedReason {
  return lookup(said)?.why ?? 'limit';
}

/** Accepts the server's `{ said, why }` items, older plain strings, or junk; never throws. */
export function normalizeUnsupported(raw: unknown): PlanUnsupported[] {
  if (!Array.isArray(raw)) return [];
  const out: PlanUnsupported[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      out.push({ said: item.trim().slice(0, 120), why: classifyUnsupported(item) });
    } else if (item && typeof item === 'object' && typeof (item as { said?: unknown }).said === 'string') {
      const said = (item as { said: string }).said.trim().slice(0, 120);
      const why = (item as { why?: unknown }).why;
      if (!said) continue;
      out.push({
        said,
        why: (UNSUPPORTED_REASONS as readonly string[]).includes(why as string) ? why as UnsupportedReason : classifyUnsupported(said),
      });
    }
  }
  return out;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** One sentence per reason. `known` is the catalogue's own note when the phrase names a known game or term. */
function message(u: PlanUnsupported, known: string | null): string {
  const said = cap(u.said);
  if (u.detail) return `${said}: ${u.detail}`;
  switch (u.why) {
    case 'not_golf': return `${said}: MATCH sets up golf rounds on a course.`;
    case 'unknown_game': return `${said}: MATCH doesn't know this game yet. Say how it's scored and it can set it up.`;
    case 'side_bet': return `${said}: add it during the round from Side bets on the scorecard.`;
    case 'game_builder': return `${said}: build it once in the Game Builder, then pick it when you set up a round.`;
    case 'in_hole': return `${said}: needs more than the strokes on the card${known ? `. ${known}` : ', so it can\'t be scored yet.'}`;
    case 'format': return `${said}: MATCH scores each player's own ball, so team shot formats can't be scored yet.`;
    case 'limit': return `${said}: ${known ?? 'MATCH can\'t do this yet.'}`;
    case 'not_money': return `Playing ${u.said.replace(/^playing\s+/i, '')}: games without an amount are set up with no money, and MATCH shows who won.`;
    case 'house_rule': return `${said}: ${known ?? 'agreed on the tee, nothing to set up.'}`;
    case 'conflict': return `You said ${u.said}. Check it below, then keep it or say it again.`;
    case 'unclear': return `Didn't follow “${u.said}”. Say it another way, or start without it.`;
  }
}

/** Several groups or a big field: a tournament links one round per group. */
const BIG_FIELD = ROUND_TERMS.find(t => t.id === 'big_groups');
const namesBigField = (said: string) =>
  !!BIG_FIELD && BIG_FIELD.aliases.some(a => hasPhrase(said.toLowerCase(), a));

function fixesFor(u: PlanUnsupported): DraftFix[] {
  if (u.why === 'limit' && namesBigField(u.said)) return [{ label: 'Start a tournament', open: 'tournament' }];
  switch (u.why) {
    case 'unknown_game':
      return [{ label: 'Describe it', open: 'edit' }, { label: 'Game Builder', open: 'builder', target: u.said }];
    case 'game_builder':
      return [{ label: 'Open the Game Builder', open: 'builder', target: u.said }];
    default:
      return [];
  }
}

/** Stable key so "Keep as shown" survives re-resolving the draft. */
export const noteKey = (u: PlanUnsupported) => `${u.why}:${u.said.toLowerCase()}`;

/**
 * Splits what wasn't set up into blocking issues (conflict, unclear: the golfer must look)
 * and notes (everything else). Acknowledged issues are dropped.
 */
export function explainUnsupported(
  items: PlanUnsupported[],
  acknowledged: string[] = [],
): { notes: DraftNote[]; issues: DraftIssue[] } {
  const notes: DraftNote[] = [];
  const issues: DraftIssue[] = [];
  const seen = new Set<string>();
  for (const u of items) {
    const key = noteKey(u);
    if (seen.has(key)) continue;
    seen.add(key);
    const known = lookup(u.said)?.note ?? null;
    if (u.why === 'conflict' || u.why === 'unclear') {
      if (acknowledged.includes(key)) continue;
      issues.push({
        field: 'games',
        code: u.why,
        key,
        message: message(u, known),
        fixes: u.why === 'conflict'
          ? [{ label: 'Looks right', apply: { acknowledged: [key] } }, { label: 'Say it again', open: 'edit' }]
          : [{ label: 'Say it again', open: 'edit' }, { label: 'Start without it', apply: { acknowledged: [key] } }],
      });
    } else {
      notes.push({ said: u.said, why: u.why, message: message(u, known), fixes: fixesFor(u) });
    }
  }
  return { notes, issues };
}

/** The golfer is playing for something other than money. */
export const playsForNoMoney = (plan: RoundPlan) => plan.unsupported.some(u => u.why === 'not_money');

/**
 * Nothing in what was said describes a round: no course, no players, no games. The
 * screen asks again (with any notes) instead of showing an empty review full of red.
 */
export function isNotARound(plan: RoundPlan): boolean {
  return !plan.course.query && !plan.course.tee && !plan.players.length && !plan.games.length && plan.userHandicap == null;
}
