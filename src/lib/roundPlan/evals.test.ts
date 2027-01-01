/**
 * Round-plan evals, the deterministic half (runs on every PR).
 *
 * 1. Engine: every eval case's expected plan resolves into the games the app plays,
 *    with the right team scoring, payout and stakes. If this fails, the app can't
 *    play a game the model correctly understood.
 * 2. Coverage: every game in the grounding catalogue has at least one eval case,
 *    and every game the app can't play has a case that checks it is flagged.
 * 3. Offline parser: the no-network fallback's score on the cases may not drop.
 *
 * The model half (the real prompt, live) is evals/round-plan/run.ts.
 */
import { describe, it, expect } from 'vitest';
import { CASES, type GameExpect } from '../../../evals/round-plan/cases';
import { scoreCase } from '../../../evals/round-plan/score';
import { GOLF_GAMES, ROUND_TERMS } from '../../../supabase/functions/_shared/golfGames';
import { SYSTEM } from '../../../supabase/functions/_shared/planRoundPrompt';
import { resolveGames } from './games';
import { buildDraft, canTeeOff, type DraftDeps } from './buildDraft';
import { customGamesTransfers } from '@/lib/games/custom/round';
import { localParse, unsaidAmounts } from './localParse';
import { UNSUPPORTED_REASONS, type DraftPlayer, type PlanGame, type RoundPlan } from './types';

const you: DraftPlayer = { key: 'you', name: 'Sam Carter', kind: 'you', profileId: 'me', handicap: 8, saidAs: null, spoken: '', alternatives: [] };

function draftPlayers(others: string[]): DraftPlayer[] {
  return [you, ...others.map((name, i) => ({
    key: `p${i + 1}`, name, kind: 'guest' as const, profileId: null, handicap: null, saidAs: null, spoken: name, alternatives: [],
  }))];
}

function toPlanGame(e: GameExpect): PlanGame {
  return {
    stake: null, carryover: null, autoPress: null, modified: null, teams: null, teamScoring: null, perHole: null, custom: null,
    ...e,
  } as PlanGame;
}

describe('round-plan eval: engine', () => {
  // Cases about review-screen issues (a game for the wrong player count, a huge amount)
  // are checked by the draft eval below.
  const withGames = CASES.filter(c => c.expect.games?.length && !c.draft?.issue);
  for (const c of withGames) {
    it(c.id, () => {
      const games = c.expect.games!.map(g => toPlanGame('oneOf' in g ? g.oneOf[0] : g));
      let n = 0;
      const r = resolveGames({ games, players: draftPlayers(c.expect.players ?? []), isPro: true, useNet: true, generateId: () => `g${++n}` });

      if (c.engine?.issue) {
        expect(r.issues.map(i => i.message).join(' | ')).toMatch(new RegExp(c.engine.issue, 'i'));
        return;
      }
      expect(r.issues.map(i => i.message)).toEqual([]);
      expect(r.games).toHaveLength(games.length);
      for (const want of c.engine?.games ?? []) {
        const got = r.games.find(g => g.type === want.type);
        expect(got, `${c.id}: no ${want.type} game`).toBeDefined();
        for (const [k, v] of Object.entries(want)) {
          expect((got as unknown as Record<string, unknown>)[k], `${c.id}: ${want.type}.${k}`).toEqual(v);
        }
      }
      if (c.engine?.assumption) {
        expect(r.assumptions.map(a => a.message).join(' | ')).toMatch(new RegExp(c.engine.assumption, 'i'));
      }
      if (c.engine?.money) {
        // Play the resolved games on the short card; custom games settle through the engine.
        const { rows, stake, balance } = c.engine.money;
        const seats = draftPlayers(c.expect.players ?? []);
        const holeInfo = rows.map((_, i) => ({ number: i + 1, par: 4, handicap: i + 1 }));
        const scores = rows.flatMap((row, h) => seats.map((p, i) => ({ id: `${p.key}${h}`, playerId: p.key, roundId: 'r', holeNumber: h + 1, strokes: row[i] })));
        const games = r.games.map(g => (stake != null ? { ...g, stakes: stake } : g));
        const got: Record<string, number> = {};
        for (const t of customGamesTransfers(games, seats.map(p => ({ id: p.key })), scores, holeInfo, true)) {
          const from = t.from === 'you' ? 'me' : seats.find(p => p.key === t.from)!.name;
          const to = t.to === 'you' ? 'me' : seats.find(p => p.key === t.to)!.name;
          got[from] = Math.round(((got[from] ?? 0) - t.amount) * 100) / 100;
          got[to] = Math.round(((got[to] ?? 0) + t.amount) * 100) / 100;
        }
        for (const [name, v] of Object.entries(balance)) expect(got[name] ?? 0, `${c.id}: ${name}`).toBeCloseTo(v, 2);
      }
    });
  }
});

/**
 * Draft eval: the expected plan (what the model should say) run through buildDraft, the
 * way the review screen gets it. Checks how the app adapts: the blocking issue, the
 * one-tap fixes it offers, the notes it explains, and whether the round can start
 * once the golfer taps a fix.
 */
function planFor(c: (typeof CASES)[number]): RoundPlan {
  const e = c.expect;
  const notARound = c.draft?.notARound ?? e.notARound ?? false;
  return {
    course: {
      // A case that names only the tee (or holes) said no course: keep it unsaid.
      query: notARound ? null : e.course ? e.course.query ?? null : 'Test Golf Club', tee: e.course?.tee ?? null,
      holes: e.course?.holes ?? null, nine: e.course?.nine ?? null,
    },
    // Handicaps given, so these cases test the games. The missing-handicap question has its own tests.
    players: (e.players ?? []).map(name => ({ name, handicap: 12 })),
    userPlaying: e.userPlaying ?? true,
    userHandicap: e.userHandicap ?? null,
    games: (e.games ?? []).map(g => toPlanGame('oneOf' in g ? g.oneOf[0] : g)),
    handicaps: e.handicaps ? { mode: e.handicaps.mode, percent: e.handicaps.percent ?? null } : null,
    unsupported: (e.why ?? []).map(w => ({ said: w.said.split('|')[0], why: Array.isArray(w.why) ? w.why[0] : w.why })),
  };
}

function draftDeps(free: boolean): DraftDeps {
  let n = 0;
  return {
    // Whatever was said is found, so the draft eval is about games, players and notes.
    searchCourses: async q => [{ id: 'c1', club_name: q, course_name: q }],
    getCourseDetails: async () => null,
    friends: [],
    user: { profileId: 'me', name: 'Sam Carter', handicap: 8, teePreference: null },
    isPro: !free,
    maxPlayers: free ? 4 : 8,
    generateId: () => `g${++n}`,
  };
}

describe('round-plan eval: draft (how the review screen adapts)', () => {
  for (const c of CASES.filter(x => x.draft)) {
    it(c.id, async () => {
      const d = c.draft!;
      const plan = planFor(c);
      const deps = draftDeps(!!d.free);
      const first = await buildDraft(plan, c.text, 'ai', deps);
      const offered = [...first.issues.flatMap(i => i.fixes ?? []), ...first.notes.flatMap(x => x.fixes)].map(f => f.label);
      if (d.notARound != null) expect(first.notARound, `${c.id}: notARound`).toBe(d.notARound);
      if (d.issue) expect(first.issues.map(i => i.code), `${c.id}: issues ${first.issues.map(i => i.message).join(' | ')}`).toContain(d.issue);
      if (d.fix) expect(offered.join(' | '), `${c.id}: fixes`).toMatch(new RegExp(d.fix, 'i'));
      for (const why of d.notes ?? []) expect(first.notes.map(x => x.why), `${c.id}: notes`).toContain(why);
      if (d.seats != null) expect(first.players.length).toBe(d.seats);
      const after = d.then ? await buildDraft(plan, c.text, 'ai', deps, d.then) : first;
      if (d.assumption) expect(after.assumptions.map(a => a.message).join(' | ')).toMatch(new RegExp(d.assumption, 'i'));
      if (d.games) expect(after.games.map(g => (g.type === 'custom' ? `custom:${g.spec?.name}` : g.type)).sort()).toEqual([...d.games].sort());
      if (d.ready != null) {
        expect(canTeeOff(after), `${c.id}: ready — issues: ${after.issues.map(i => i.message).join(' | ')}`).toBe(d.ready);
      }
    });
  }
});

describe('round-plan eval: catalogue coverage', () => {
  const covered = new Set(CASES.flatMap(c => c.catalog));

  it('every catalogued game has an eval case', () => {
    expect(GOLF_GAMES.map(g => g.id).filter(id => !covered.has(id))).toEqual([]);
  });

  it('every playable game has a case that sets it up', () => {
    const playable = GOLF_GAMES.filter(g => g.support.status === 'yes' || g.support.status === 'as').map(g => g.id);
    // "Just keep score" sets up no game on purpose.
    const setUp = new Set(['keep_score', ...CASES.filter(c => c.expect.games?.length).flatMap(c => c.catalog)]);
    expect(playable.filter(id => !setUp.has(id))).toEqual([]);
  });

  it('every game the app does not play from a sentence has a case that checks it is flagged', () => {
    const notPlayable = GOLF_GAMES.filter(g => g.support.status !== 'yes' && g.support.status !== 'as').map(g => g.id);
    const flagged = new Set(CASES.filter(c => c.expect.unsupported?.length || c.expect.why?.length).flatMap(c => c.catalog));
    expect(notPlayable.filter(id => !flagged.has(id))).toEqual([]);
  });

  it('every round term (beer stakes, mulligans, 27 holes...) has an eval case', () => {
    expect(ROUND_TERMS.map(t => t.id).filter(id => !covered.has(id))).toEqual([]);
  });

  it('every reason a request is not set up has a case that checks it', () => {
    const reasons = new Set(CASES.flatMap(c => (c.expect.why ?? []).flatMap(w => (Array.isArray(w.why) ? w.why : [w.why]))));
    expect(UNSUPPORTED_REASONS.filter(r => !reasons.has(r))).toEqual([]);
  });

  it('catalogue ids are unique', () => {
    const ids = GOLF_GAMES.map(g => g.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('the prompt carries the whole glossary', () => {
    for (const g of GOLF_GAMES) expect(SYSTEM, g.id).toContain(g.name);
  });
});

/**
 * The offline parser (used when the network or model fails) is scored on every
 * case it can set up (AI-only cases are skipped), unsupported flags included. Raise
 * LOCAL_BASELINE when it improves; never lower it for the same set of cases.
 */
const LOCAL_BASELINE = 137;

describe('round-plan eval: offline parser', () => {
  it(`passes at least ${LOCAL_BASELINE} of the ${CASES.filter(c => !c.aiOnly).length} cases it can set up`, () => {
    const scored = CASES.filter(c => !c.aiOnly).map(c => scoreCase(c, localParse(c.text)));
    const passed = scored.filter(s => s.pass).length;
    if (process.env.EVAL_VERBOSE) {
      for (const s of scored.filter(x => !x.pass)) console.log(`  ✗ ${s.id}: ${s.failures.join('; ')}`);
    }
    console.log(`offline parser: ${passed}/${scored.length} cases`);
    expect(passed).toBeGreaterThanOrEqual(LOCAL_BASELINE);
  });

  // Money safety check: an AI amount the golfer never said blocks tee-off. Amounts
  // said without digits ("a quarter a point") were missing, so a correct plan was blocked.
  it('accepts amounts said in words', () => {
    const plan = (stake: number) => ({ ...localParse('x'), games: [{ type: 'vegas' as const, stake, carryover: null, autoPress: null, modified: null, teams: null, teamScoring: null, perHole: null, custom: null }] });
    expect(unsaidAmounts(plan(0.25), 'vegas a quarter a point')).toEqual([]);
    expect(unsaidAmounts(plan(0.5), 'fifty cents a point vegas')).toEqual([]);
    expect(unsaidAmounts(plan(1), 'vegas for a buck')).toEqual([]);
    expect(unsaidAmounts(plan(0.25), 'vegas for a dollar')).toEqual([{ type: 'vegas', stake: 0.25 }]);
  });
});
