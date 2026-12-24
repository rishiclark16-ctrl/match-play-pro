/**
 * Scores a RoundPlan against an eval case. Returns every mismatch in plain words,
 * so a failing case reads like a bug report ("low-total-named: match teamScoring
 * was best, expected aggregate").
 */
import type { PlanCustomSpec, PlanGame, RoundPlan } from '../../src/lib/roundPlan/types';
import { isNotARound } from '../../src/lib/roundPlan/notes';
import { FRIENDS, type EvalCase, type GameExpect } from './cases';
import { matchFriend, type FriendLike } from '../../src/lib/roundPlan/names';

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
const SELF = new Set(['me', 'i', 'myself', 'you']);

/**
 * Who a name ends up being in the app. A name that the app's friend matcher resolves
 * ("Jim", "James" and "James Reid" all become the friend James Reid) is that friend;
 * anything else is compared by first name. So the eval scores the round the golfer
 * gets, not the model's spelling. Set per case by scoreCase().
 */
let friendPool: FriendLike[] = [];
function person(name: string): string {
  if (SELF.has(norm(name))) return 'me';
  const m = matchFriend(name, friendPool);
  return m.kind === 'match' ? norm(m.friend.name) : norm(name).split(' ')[0];
}

function sameTeams(actual: [string[], string[]] | null, expected: [string[], string[]]): boolean {
  if (!actual) return false;
  const key = (t: string[]) => t.map(person).sort().join('+');
  const a = [key(actual[0]), key(actual[1])].sort();
  const e = [key(expected[0]), key(expected[1])].sort();
  return a[0] === e[0] && a[1] === e[1];
}

/**
 * A custom game matches when its structure does: the kind of sides (and the teams),
 * the set of contests (kind + metric, and rank tables), ties when they matter,
 * multipliers, segments count, scoring, payout and quota. Names and money style
 * defaults are not compared.
 */
function customDiffs(got: PlanCustomSpec | null, want: PlanCustomSpec): string[] {
  if (!got) return ['custom rules missing'];
  const out: string[] = [];
  if (got.sides.kind !== want.sides.kind) out.push(`custom sides were ${got.sides.kind}, expected ${want.sides.kind}`);
  if (want.sides.teams?.length === 2 && !sameTeams((got.sides.teams as [string[], string[]]) ?? null, want.sides.teams as [string[], string[]])) {
    out.push(`custom teams were ${JSON.stringify(got.sides.teams)}, expected ${JSON.stringify(want.sides.teams)}`);
  }
  if (want.sides.kind === 'one_vs_field' && got.sides.loneWeight !== want.sides.loneWeight) out.push(`custom loneWeight was ${got.sides.loneWeight}, expected ${want.sides.loneWeight}`);
  const key = (c: PlanCustomSpec['contests'][number]) => `${c.kind}:${c.kind === 'diff' || c.kind === 'rank' || want.sides.kind !== 'one_vs_field' ? c.metric : '*'}${c.kind === 'rank' ? `:${(c.table ?? []).join('/')}` : ''}`;
  const g = got.contests.map(key).sort().join(', ');
  const w = want.contests.map(key).sort().join(', ');
  if (g !== w) out.push(`custom contests were [${g}], expected [${w}]`);
  if (want.contests.some(c => c.kind === 'low_wins') && got.ties !== want.ties) out.push(`custom ties were ${got.ties}, expected ${want.ties}`);
  const mul = (m: PlanCustomSpec['multipliers']) => m.map(x => `${x.when}x${x.factor}${x.holes ? `@${x.holes.join('/')}` : ''}`).sort().join(', ');
  if (mul(got.multipliers) !== mul(want.multipliers)) out.push(`custom multipliers were [${mul(got.multipliers)}], expected [${mul(want.multipliers)}]`);
  if (got.segments.length !== want.segments.length) out.push(`custom has ${got.segments.length} bets, expected ${want.segments.length}`);
  if (got.scoring !== want.scoring) out.push(`custom scoring was ${got.scoring}, expected ${want.scoring}`);
  if (got.payout !== want.payout) out.push(`custom payout was ${got.payout}, expected ${want.payout}`);
  if (got.quota !== want.quota) out.push(`custom quota was ${got.quota}, expected ${want.quota}`);
  return out;
}

/** Mismatches between one actual game and one expectation. */
function gameDiffs(g: PlanGame, e: GameExpect): string[] {
  const out: string[] = [];
  for (const [field, want] of Object.entries(e)) {
    if (field === 'type') continue;
    const got = (g as unknown as Record<string, unknown>)[field];
    if (field === 'custom') {
      out.push(...customDiffs(g.custom ?? null, want as PlanCustomSpec));
    } else if (field === 'teams') {
      if (!sameTeams(g.teams, want as [string[], string[]])) out.push(`${g.type} teams were ${JSON.stringify(g.teams)}, expected ${JSON.stringify(want)}`);
    } else if (want === false) {
      if (got === true) out.push(`${g.type} ${field} was true, expected not`);
    } else if (typeof want === 'number') {
      if (typeof got !== 'number' || Math.abs(got - want) > 0.001) out.push(`${g.type} ${field} was ${got}, expected ${want}`);
    } else if (got !== want) {
      out.push(`${g.type} ${field} was ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
    }
  }
  return out;
}

export interface CaseScore {
  id: string;
  pass: boolean;
  failures: string[];
}

export function scoreCase(c: EvalCase, plan: RoundPlan): CaseScore {
  const f: string[] = [];
  const e = c.expect;
  friendPool = (c.friends ?? FRIENDS).map((name, i) => ({ profileId: `f${i}`, name, handicap: null }));

  if (e.shots) for (const [name, n] of Object.entries(e.shots)) {
    const got = plan.players.find(p => person(p.name) === person(name))?.shots ?? 0;
    if (got !== n) f.push(`${name} got ${got} shots, expected ${n}`);
  }
  if (e.userShots !== undefined && (plan.userShots ?? 0) !== e.userShots) f.push(`you got ${plan.userShots ?? 0} shots, expected ${e.userShots}`);
  if (e.players) {
    const got = plan.players.map(p => person(p.name)).sort();
    const want = e.players.map(person).sort();
    if (got.join(',') !== want.join(',')) f.push(`players were [${got}], expected [${want}]`);
  }

  const matched = new Set<number>();
  for (const item of e.games ?? []) {
    const options = 'oneOf' in item ? item.oneOf : [item];
    let best: { idx: number; diffs: string[] } | null = null;
    for (const opt of options) {
      plan.games.forEach((g, idx) => {
        if (g.type !== opt.type || matched.has(idx)) return;
        const diffs = gameDiffs(g, opt);
        if (!best || diffs.length < best.diffs.length) best = { idx, diffs };
      });
    }
    const found = best as { idx: number; diffs: string[] } | null;
    if (!found) {
      f.push(`missing game ${options.map(o => o.type).join(' or ')}`);
      continue;
    }
    matched.add(found.idx);
    f.push(...found.diffs);
  }
  if (e.noGames && plan.games.length) f.push(`expected no games, got ${plan.games.map(g => g.type).join(', ')}`);
  if (!e.extraGames && !e.noGames) {
    const extra = plan.games.filter((_, i) => !matched.has(i)).map(g => g.type);
    if (extra.length) f.push(`unexpected games: ${extra.join(', ')}`);
  }

  const items = plan.unsupported.map(u => (typeof u === 'string' ? { said: u, why: null } : u));
  const said = items.map(u => u.said).join(' | ').toLowerCase();
  if (e.unsupported) {
    // Each keyword is a case-insensitive pattern ("net|medal" accepts either word).
    for (const k of e.unsupported) if (!new RegExp(k, 'i').test(said)) f.push(`unsupported should mention "${k}" (got: ${said || 'nothing'})`);
  }
  for (const w of e.why ?? []) {
    // The item that names it must carry one of the accepted reasons.
    const hit = items.filter(u => new RegExp(w.said, 'i').test(u.said));
    const ok = (Array.isArray(w.why) ? w.why : [w.why]);
    if (!hit.length) f.push(`unsupported should name "${w.said}" as ${ok.join(' or ')} (got: ${said || 'nothing'})`);
    else if (!hit.some(u => u.why && ok.includes(u.why))) f.push(`"${w.said}" was ${hit.map(u => u.why).join('/')}, expected ${ok.join(' or ')}`);
  }
  if (e.nothingUnsupported && items.length) f.push(`nothing should be flagged, got: ${said}`);
  if (e.notARound != null && isNotARound(plan) !== e.notARound) f.push(e.notARound ? 'should not describe a round' : 'should describe a round');

  if (e.course) {
    const c2 = plan.course;
    if (e.course.query && !norm(c2.query ?? '').includes(norm(e.course.query))) f.push(`course was "${c2.query}", expected "${e.course.query}"`);
    if (e.course.tee && !norm(c2.tee ?? '').includes(norm(e.course.tee))) f.push(`tee was "${c2.tee}", expected "${e.course.tee}"`);
    if (e.course.holes && c2.holes !== e.course.holes) f.push(`holes were ${c2.holes}, expected ${e.course.holes}`);
    if (e.course.nine && c2.nine !== e.course.nine) f.push(`nine was ${c2.nine}, expected ${e.course.nine}`);
  }
  if (e.handicaps) {
    const h = plan.handicaps;
    if (!h || h.mode !== e.handicaps.mode || (e.handicaps.percent != null && h.percent !== e.handicaps.percent)) {
      f.push(`handicaps were ${JSON.stringify(h)}, expected ${JSON.stringify(e.handicaps)}`);
    }
  }
  if (e.userPlaying != null && plan.userPlaying !== e.userPlaying) f.push(`userPlaying was ${plan.userPlaying}`);
  if (e.userHandicap != null && plan.userHandicap !== e.userHandicap) f.push(`userHandicap was ${plan.userHandicap}, expected ${e.userHandicap}`);

  return { id: c.id, pass: f.length === 0, failures: f };
}
