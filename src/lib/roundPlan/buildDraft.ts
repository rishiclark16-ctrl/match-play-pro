/**
 * RoundPlan (what was said) -> RoundDraft (a real, reviewable round).
 *
 * Pure apart from the injected course lookups, so every rule is unit-tested.
 * Nothing here guesses silently: each decision made on the user's behalf is an
 * `assumption` (shown as a tappable line), and anything that would make the round
 * wrong is an `issue` that blocks "Tee off" until fixed.
 */
import { applyRuleOptions, DEFAULT_RULE_OPTIONS, type RuleOptions } from '@/lib/games/ruleOptions';
import { holesToPlay } from '@/lib/holesToPlay';
import { missingHandicaps, namesHave } from '@/lib/missingHandicaps';
import type { GameConfig, HoleInfo } from '@/types/golf';
import type {
  DraftAssumption, DraftIssue, DraftNote, DraftOverrides, DraftPlayer, PlanGameType, PlanSource, RoundPlan,
} from './types';
import { displayName, matchFriend, type FriendLike } from './names';
import { courseDisplayName, courseQueryVariants, pickCourse, type CourseCandidate } from './courseMatch';
import { chooseTee, type TeeLike } from './teeMatch';
import { GAME_LABEL, gameKey, playedAsType, resolveGames } from './games';
import { unsaidAmounts } from './localParse';
import { explainUnsupported, isNotARound, playsForNoMoney } from './notes';

export type { DraftOverrides } from './types';

export interface CourseTee extends TeeLike {
  holes?: { par: number; yardage?: number; handicap?: number }[];
}

export interface CourseDetails extends CourseCandidate {
  tees?: { male?: CourseTee[]; female?: CourseTee[] };
}

export interface DraftDeps {
  searchCourses: (query: string) => Promise<CourseCandidate[]>;
  getCourseDetails: (id: string) => Promise<CourseDetails | null>;
  friends: FriendLike[];
  user: { profileId: string; name: string; handicap: number | null; teePreference: string | null };
  isPro: boolean;
  /** Max players for the user's tier (TIER_LIMITS). */
  maxPlayers: number;
  generateId: () => string;
}

export interface DraftCourse {
  candidate: CourseCandidate;
  details: CourseDetails | null;
  name: string;
}

export interface RoundDraft {
  source: PlanSource;
  text: string;
  course: DraftCourse | null;
  /** The course as said, for the search box when it needs picking. */
  courseQuery: string | null;
  /** Other courses the user might have meant (shown when picking). */
  courseChoices: CourseCandidate[];
  tee: CourseTee | null;
  teeChoices: CourseTee[];
  holes: 9 | 18;
  holeInfo: HoleInfo[];
  slope: number | null;
  rating: number | null;
  players: DraftPlayer[];
  games: GameConfig[];
  /** How strokes and scoring work (already applied to `games`). */
  ruleOptions: RuleOptions;
  needsPro: PlanGameType[];
  /** Game id -> game key, so the review screen can change a game's amount or teams. */
  gameKeys: Record<string, string>;
  handicapMode: 'full' | 'none' | 'percent';
  handicapPercent: number | null;
  assumptions: DraftAssumption[];
  issues: DraftIssue[];
  /** Things said that weren't set up, each explained (never blocking). */
  notes: DraftNote[];
  /** Nothing said describes a round: the screen asks again instead of reviewing. */
  notARound: boolean;
}

const MAX_SEARCHES = 4;

/** Searches what was said, then looser variants, until one course is clearly it. */
export async function findCourse(
  query: string,
  search: DraftDeps['searchCourses'],
): Promise<{ pick: ReturnType<typeof pickCourse>; searched: number }> {
  const all: CourseCandidate[] = [];
  let searched = 0;
  let last = pickCourse(query, []);
  for (const variant of courseQueryVariants(query).slice(0, MAX_SEARCHES)) {
    searched++;
    try {
      all.push(...(await search(variant)));
    } catch {
      // One failed variant shouldn't sink the others.
    }
    last = pickCourse(query, all);
    if (last.kind === 'confident') break;
  }
  return { pick: last, searched };
}

function teesOf(details: CourseDetails | null): CourseTee[] {
  return details?.tees?.male?.length ? details.tees.male : details?.tees?.female ?? [];
}

/** Hole info for the round. Back nine keeps its real hole numbers' pars and stroke indexes, renumbered 1-9. */
export function holeInfoFor(tee: CourseTee | null, holes: 9 | 18, nine: 'front' | 'back' | null): HoleInfo[] {
  const src = tee?.holes?.length ? tee.holes : null;
  if (!src) {
    return Array.from({ length: holes }, (_, i) => ({ number: i + 1, par: 4 }));
  }
  const slice = holes === 9 ? (nine === 'back' && src.length >= 18 ? src.slice(9, 18) : src.slice(0, 9)) : src.slice(0, 18);
  return slice.map((h, i) => ({ number: i + 1, par: h.par, handicap: h.handicap, yardage: h.yardage }));
}

export function resolvePlayers(
  plan: RoundPlan,
  deps: Pick<DraftDeps, 'friends' | 'user' | 'maxPlayers'>,
  friendFor: Record<string, string | null> = {},
): { players: DraftPlayer[]; issues: DraftIssue[]; assumptions: DraftAssumption[] } {
  const issues: DraftIssue[] = [];
  const assumptions: DraftAssumption[] = [];
  const players: DraftPlayer[] = [];

  if (plan.userPlaying) {
    players.push({
      key: 'you',
      name: deps.user.name || 'You',
      kind: 'you',
      profileId: deps.user.profileId,
      handicap: plan.userHandicap ?? deps.user.handicap,
      saidAs: null,
      spoken: '',
      alternatives: [],
    });
  }

  const taken = new Set<string>([deps.user.profileId]);
  const seenNames = new Set<string>();
  plan.players.forEach((p, i) => {
    const said = p.name.trim();
    const dedupeKey = said.toLowerCase();
    if (!said || seenNames.has(dedupeKey)) return;
    seenNames.add(dedupeKey);
    const key = `p${i + 1}`;
    if (dedupeKey in friendFor) {
      const chosen = deps.friends.find(f => f.profileId === friendFor[dedupeKey]);
      if (chosen && !taken.has(chosen.profileId)) {
        taken.add(chosen.profileId);
        players.push({
          key, name: chosen.name, kind: 'friend', profileId: chosen.profileId,
          handicap: p.handicap ?? chosen.handicap, saidAs: said, spoken: said, alternatives: [],
        });
      } else {
        players.push({ key, name: displayName(said), kind: 'guest', profileId: null, handicap: p.handicap, saidAs: null, spoken: said, alternatives: [] });
      }
      return;
    }
    const m = matchFriend(said, deps.friends, taken);
    if (m.kind === 'match') {
      taken.add(m.friend.profileId);
      players.push({
        key, name: m.friend.name, kind: 'friend', profileId: m.friend.profileId,
        handicap: p.handicap ?? m.friend.handicap,
        saidAs: m.friend.name.toLowerCase().startsWith(said.toLowerCase()) ? null : said,
        spoken: said,
        alternatives: [],
      });
    } else if (m.kind === 'ambiguous') {
      players.push({
        key, name: displayName(said), kind: 'guest', profileId: null, handicap: p.handicap,
        saidAs: said, spoken: said, alternatives: m.candidates.map(c => ({ profileId: c.profileId, name: c.name, handicap: c.handicap })),
      });
      issues.push({ field: 'players', code: 'player_ambiguous', message: `Which ${displayName(said)}? ${m.candidates.map(c => c.name).join(' or ')}` });
    } else {
      players.push({
        key, name: displayName(said), kind: 'guest', profileId: null, handicap: p.handicap,
        saidAs: null, spoken: said, alternatives: [],
      });
      assumptions.push({
        field: 'players',
        message: `${displayName(said)} isn't in your friends, so they're a guest${p.handicap == null ? ' with no handicap' : ''}`,
      });
    }
  });

  if (!plan.userPlaying) {
    // Seat 1 of every round is the person who starts it (useCreateSupabaseRound), so a
    // scorekeeper who isn't playing would be scored as the first player.
    issues.push({
      field: 'players', code: 'not_playing',
      message: "Keeping score without playing isn't supported yet. Have one of the players start the round, or play in it yourself",
      fixes: [{ label: "I'm playing too", apply: { userPlaying: true } }],
    });
  }
  if (!players.length) {
    issues.push({ field: 'players', code: 'no_players', message: 'Who is playing?', fixes: [{ label: 'Say who', open: 'edit' }] });
  }
  if (players.length > deps.maxPlayers) {
    issues.push({
      field: 'players', code: 'player_limit',
      message: deps.maxPlayers >= 8
        ? `${players.length} players is more than one round holds (8). Start a round for each group`
        : `${players.length} players is over your limit of ${deps.maxPlayers}`,
      fixes: deps.maxPlayers >= 8 ? [{ label: 'Say it again', open: 'edit' }] : [{ label: 'Unlock with Pro', open: 'paywall' }, { label: 'Say it again', open: 'edit' }],
    });
  }
  return { players, issues, assumptions };
}

export async function buildDraft(
  plan: RoundPlan,
  text: string,
  source: PlanSource,
  deps: DraftDeps,
  overrides: DraftOverrides = {},
): Promise<RoundDraft> {
  const issues: DraftIssue[] = [];
  const assumptions: DraftAssumption[] = [];
  const acknowledged = overrides.acknowledged ?? [];
  // Review-screen answers that change what was said.
  if (overrides.userPlaying) plan = { ...plan, userPlaying: true };
  if (overrides.handicaps === 'full') plan = { ...plan, handicaps: { mode: 'full', percent: null } };
  const notARound = isNotARound(plan);

  // ── Course + tee ──
  let course: DraftCourse | null = null;
  let courseChoices: CourseCandidate[] = [];
  if (overrides.course) {
    const details = await deps.getCourseDetails(overrides.course.id).catch(() => null);
    course = { candidate: overrides.course, details, name: courseDisplayName(overrides.course) };
    if (!details) assumptions.push({ field: 'course', message: `Couldn't load the scorecard for ${course.name}; using par 4s` });
  } else if (plan.course.query) {
    const { pick } = await findCourse(plan.course.query, deps.searchCourses);
    if (pick.kind === 'confident') {
      const details = await deps.getCourseDetails(pick.course.id).catch(() => null);
      course = { candidate: pick.course, details, name: courseDisplayName(pick.course) };
      courseChoices = pick.others;
      if (!details) assumptions.push({ field: 'course', message: `Couldn't load the scorecard for ${course.name}; using par 4s` });
    } else if (pick.kind === 'choose') {
      courseChoices = pick.candidates;
      issues.push({ field: 'course', code: 'course', message: `Which "${plan.course.query}"?`, fixes: [{ label: 'Pick the course', open: 'course' }] });
    } else {
      issues.push({ field: 'course', code: 'course', message: `Couldn't find "${plan.course.query}". Search for it`, fixes: [{ label: 'Search', open: 'course' }] });
    }
  } else {
    issues.push({ field: 'course', code: 'course', message: 'Which course?', fixes: [{ label: 'Search', open: 'course' }] });
  }

  const teeChoices = teesOf(course?.details ?? null);
  const pinned = overrides.teeName ? teeChoices.find(t => t.tee_name === overrides.teeName) : undefined;
  const teeChoice = pinned
    ? { tee: pinned, how: 'named' as const, note: null }
    : chooseTee(teeChoices, plan.course.tee, deps.user.teePreference);
  const tee = teeChoice?.tee ?? null;
  if (teeChoice?.note) assumptions.push({ field: 'tee', message: teeChoice.note });

  const cardHoles = tee?.number_of_holes ?? tee?.holes?.length ?? 18;
  const holes: 9 | 18 = plan.course.holes ?? (cardHoles === 9 ? 9 : 18);
  const twice = holes === 18 && cardHoles === 9;
  if (twice) assumptions.push({ field: 'holes', message: 'This is a 9-hole course, so you play it twice' });
  if (holes === 9 && plan.course.nine === 'back') {
    assumptions.push({ field: 'holes', message: 'Back nine: holes 10–18, shown as 1–9 on the card' });
  }
  const holeInfo = twice ? holesToPlay(holeInfoFor(tee, 9, null), 18) : holeInfoFor(tee, holes, plan.course.nine);

  // ── Players ──
  const p = resolvePlayers(plan, deps, overrides.friendFor);
  issues.push(...p.issues);
  assumptions.push(...p.assumptions);
  const typed = overrides.handicapFor ?? {};
  let players = p.players.map(pl => {
    const said = pl.spoken.toLowerCase();
    return said in typed ? { ...pl, handicap: typed[said] } : pl;
  });

  // ── Handicaps ──
  const handicapMode = plan.handicaps?.mode ?? 'full';
  const handicapPercent = handicapMode === 'percent' ? plan.handicaps?.percent ?? null : null;
  if (handicapMode === 'percent') {
    if (handicapPercent == null || handicapPercent <= 0 || handicapPercent > 100) {
      issues.push({
        field: 'players', code: 'handicap_percent',
        message: handicapPercent == null ? 'What percentage of handicaps?' : `${handicapPercent}% of handicaps? It has to be between 1% and 100%`,
        fixes: [{ label: 'Use full handicaps', apply: { handicaps: 'full' } }, { label: 'Say it again', open: 'edit' }],
      });
    } else {
      // The games take the percentage off the course handicap, never off the index (rule 6).
      assumptions.push({ field: 'handicaps', message: `${handicapPercent}% of handicaps` });
    }
  } else if (handicapMode === 'none') {
    assumptions.push({ field: 'handicaps', message: 'Gross scores, no handicap strokes' });
  }

  // ── Games ──
  const dropped = new Set(overrides.dropGames ?? []);
  const g = resolveGames({
    // Match the dropped types both as said and as played ("Stableford for a buck a point"
    // is played as a custom game, so "Start without Custom game" must drop it).
    games: plan.games.filter(x => !dropped.has(x.type) && !dropped.has(playedAsType(x, players.length))), players, isPro: deps.isPro, useNet: handicapMode !== 'none', generateId: deps.generateId,
    holes: holeInfo.map(h => h.number),
    overrides,
    noMoney: playsForNoMoney(plan),
  });
  issues.push(...g.issues);
  const ruleOptions = { ...DEFAULT_RULE_OPTIONS, handicapPct: handicapPercent ?? 100, ...overrides.rules };
  const games = applyRuleOptions(g.games, ruleOptions);
  const noHandicap = acknowledged.includes('no_handicap') ? [] : missingHandicaps(players, games).filter(pl => !(pl.spoken.toLowerCase() in typed));
  if (noHandicap.length) {
    issues.push({
      field: 'players', code: 'handicap_missing', key: 'no_handicap',
      message: `${namesHave(noHandicap.map(pl => (pl.kind === 'you' ? 'You' : pl.name.split(' ')[0]))).replace(/^You has/, 'You have')} no handicap`,
      fixes: [
        ...noHandicap.map(pl => ({ label: pl.kind === 'you' ? 'Add yours' : `Add ${pl.name.split(' ')[0]}'s`, open: 'handicap' as const, target: pl.spoken.toLowerCase() })),
        { label: 'Play with no strokes', apply: { acknowledged: ['no_handicap'] } },
      ],
    });
  }
  assumptions.push(...g.assumptions);
  if (g.playerOrder) {
    const order = g.playerOrder;
    players = [...players].sort((x, y) => order.indexOf(x.key) - order.indexOf(y.key));
  }
  if (!plan.games.length && !notARound) assumptions.push({ field: 'games', message: 'No game said, so just keeping score' });
  const explained = explainUnsupported(plan.unsupported, acknowledged);
  issues.push(...explained.issues);

  // An amount from the AI that the golfer never said is not trusted.
  if (source === 'ai') {
    for (const u of unsaidAmounts(plan, text)) {
      const game = plan.games.find(x => x.type === u.type && x.stake === u.stake);
      const key = game ? gameKey(game) : u.type;
      const ack = `unsaid:${key}`;
      if (overrides.stakeFor?.[key] != null || acknowledged.includes(ack)) continue;
      if (overrides.dropKeys?.includes(key) || dropped.has(u.type)) continue;
      // Already blocked for another reason (wrong player count, teams): one problem at a time.
      if (issues.some(i => i.key === key)) continue;
      const amount = Number.isInteger(u.stake) ? `$${u.stake}` : `$${u.stake.toFixed(2)}`;
      issues.push({
        field: 'games', code: 'stake_unsaid', key: ack,
        message: `Check the ${game?.custom?.name ?? GAME_LABEL[u.type] ?? u.type} amount: ${amount} wasn't in what you said`,
        fixes: [{ label: `Keep ${amount}`, apply: { acknowledged: [ack] } }, { label: 'Change it', open: 'stake', target: key }],
      });
    }
  }

  return {
    source,
    text,
    course,
    courseQuery: plan.course.query,
    courseChoices,
    tee,
    teeChoices,
    holes,
    holeInfo,
    slope: tee?.slope_rating ?? null,
    rating: tee?.course_rating ?? null,
    players,
    games,
    ruleOptions,
    needsPro: g.needsPro,
    gameKeys: g.keys,
    handicapMode,
    handicapPercent,
    assumptions,
    issues,
    notes: explained.notes,
    notARound,
  };
}

/** True when the draft can become a round right now. */
export function canTeeOff(d: RoundDraft): boolean {
  return !d.notARound && d.issues.length === 0 && d.needsPro.length === 0 && !!d.course;
}
