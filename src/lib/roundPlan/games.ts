/**
 * Turns the games a golfer asked for into GameConfig[] the scorecard can settle,
 * or explains exactly why it can't.
 *
 * Every rule here mirrors one the manual setup enforces (FormatStep player-count
 * gates, TIER_LIMITS) so a spoken round can never create a game the manual flow
 * would refuse.
 */
import type { GameConfig, Team } from '@/types/golf';
import type { DraftAssumption, DraftFix, DraftIssue, DraftOverrides, DraftPlayer, PlanGame, PlanGameType } from './types';
import { normalizeName, sameFirstName } from './names';
import { planFromSpec, resolveCustom } from './customPlan';
import { FRONT_BACK_TOTAL, PRESETS } from '@/lib/games/custom/presets';

/** The pros' Modified Stableford table (eagle 5, birdie 2, par 0, bogey -1, double or worse -3). */
const MODIFIED_STABLEFORD = { albatross: 8, eagle: 5, birdie: 2, par: 0, bogey: -1, double: -3, worse: -3 };

export const GAME_LABEL: Record<PlanGameType, string> = {
  skins: 'Skins', nassau: 'Nassau', match: 'Match play', stableford: 'Stableford',
  bestball: 'Best ball', wolf: 'Wolf', vegas: 'Vegas', nines: 'Nines', defender: 'Defender', sixes: 'Sixes', custom: 'Custom game',
};

/** Default stake and what one unit of it is, per game. Defaults match NewRound's. */
export const STAKE_UNIT: Record<PlanGameType, { default: number; unit: string } | null> = {
  skins: { default: 2, unit: 'a skin' },
  nassau: { default: 5, unit: 'a side' },
  match: { default: 10, unit: 'on the match' },
  wolf: { default: 2, unit: 'a point' },
  vegas: { default: 1, unit: 'a point' },
  nines: { default: 1, unit: 'a point' },
  defender: { default: 1, unit: 'a point' },
  sixes: { default: 1, unit: 'a point' },
  custom: { default: 1, unit: 'a point' },
  stableford: null,
  bestball: null,
};

/** Allowed total player counts (including the user), per game. */
const PLAYER_COUNTS: Record<PlanGameType, number[]> = {
  skins: [2, 3, 4, 5, 6, 7, 8],
  nassau: [2, 3, 4, 5, 6, 7, 8],
  match: [2, 4],
  stableford: [1, 2, 3, 4, 5, 6, 7, 8],
  bestball: [2, 3, 4, 5, 6, 7, 8],
  wolf: [3, 4],
  vegas: [4],
  nines: [3],
  defender: [3, 4],
  sixes: [4],
  custom: [2, 3, 4, 5, 6, 7, 8],
};

const FREE_GAMES = new Set<PlanGameType>(['match', 'skins']);

/** Largest stake we accept without asking: protects against "fifty" heard as "fifteen hundred". */
export const MAX_STAKE = 500;

/** What one unit of a team match stake is, given how it's paid. */
function matchUnit(g: Pick<GameConfig, 'matchPlayFormat' | 'matchPayout' | 'teamScoring'>): string {
  if (g.matchPlayFormat !== 'fourball') return 'on the match';
  if (g.matchPayout === 'per_hole') return g.teamScoring === 'best_and_aggregate' ? 'a point, a man' : 'a hole, a man';
  return 'a man on the match';
}

function dollars(n: number): string {
  return Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`;
}

/** "$5 a hole, a man" for a game as configured (the review screen's stake label). */
export function stakeLabel(g: GameConfig): string {
  if (g.type === 'match') return `${dollars(g.stakes)} ${matchUnit(g)}`;
  if (g.type === 'custom' && g.spec) {
    const perMan = g.spec.sides.kind !== 'individual' && g.spec.money === 'per_man' ? ', a man' : '';
    return g.spec.payout === 'per_segment'
      ? `${dollars(g.stakes)} a bet${perMan}`
      : `${dollars(g.stakes)} a ${g.spec.scoring === 'holes' ? 'hole' : 'point'}${perMan}`;
  }
  return formatStake(g.type as PlanGameType, g.stakes);
}

export const TEAM_SCORING_LABEL = {
  best: 'best ball',
  aggregate: 'low total',
  best_and_aggregate: 'low ball, low total',
} as const;

export function formatStake(type: PlanGameType, stake: number): string {
  const unit = STAKE_UNIT[type]?.unit ?? '';
  const amount = Number.isInteger(stake) ? `$${stake}` : `$${stake.toFixed(2)}`;
  return `${amount} ${unit}`.trim();
}

function countsText(counts: number[]): string {
  if (counts.length === 1) return `exactly ${counts[0]}`;
  const contiguous = counts.every((n, i) => i === 0 || n === counts[i - 1] + 1);
  return contiguous ? `${counts[0]}–${counts[counts.length - 1]}` : counts.join(' or ');
}

/** Stable id of a game within a round: its type, or "custom:<name>" (two custom games can differ). */
export function gameKey(g: Pick<PlanGame, 'type' | 'custom'>): string {
  return g.type === 'custom' ? `custom:${(g.custom?.name ?? '').toLowerCase()}` : g.type;
}

/** The nearest games that do work for this many players, most alike first. */
const SIMILAR: Partial<Record<PlanGameType, PlanGameType[]>> = {
  vegas: ['sixes', 'nines', 'defender', 'match', 'skins'],
  sixes: ['vegas', 'nines', 'defender', 'match', 'skins'],
  nines: ['sixes', 'defender', 'wolf', 'match', 'skins'],
  defender: ['nines', 'wolf', 'sixes', 'match', 'skins'],
  wolf: ['defender', 'nines', 'sixes', 'match', 'skins'],
  match: ['skins', 'nines'],
  bestball: ['skins'],
};

/** Up to two games that work for `n` players instead of `type` (Skins always offered when it fits). */
export function alternativesFor(type: PlanGameType, n: number): PlanGameType[] {
  if (n < 2) return [];
  const fits = (t: PlanGameType) => PLAYER_COUNTS[t].includes(n);
  const out: PlanGameType[] = [];
  const first = (SIMILAR[type] ?? []).find(fits);
  if (first) out.push(first);
  if (first !== 'skins' && type !== 'skins' && fits('skins')) out.push('skins');
  return out.slice(0, 2);
}

/** A stake carries over to the swapped game only when it means the same thing ($1 a point -> $1 a point). */
function swapStake(from: PlanGameType, to: PlanGameType, stake: number | null): number | null {
  const a = STAKE_UNIT[from]?.unit;
  return a && a === STAKE_UNIT[to]?.unit ? stake : null;
}

const SELF_WORDS = new Set(['me', 'i', 'myself', 'you', 'mine']);

/** Resolves a spoken team member ("me", "Jack") to a draft player key. */
function findPlayerKey(spoken: string, players: DraftPlayer[]): string | null {
  const s = normalizeName(spoken);
  if (SELF_WORDS.has(s)) return players.find(p => p.kind === 'you')?.key ?? null;
  const first = s.split(' ')[0];
  const exact = players.filter(p => normalizeName(p.name) === s || (p.saidAs && normalizeName(p.saidAs) === s));
  if (exact.length === 1) return exact[0].key;
  const byFirst = players.filter(p => {
    const pf = normalizeName(p.name).split(' ')[0];
    const sf = p.saidAs ? normalizeName(p.saidAs).split(' ')[0] : '';
    return pf === first || sf === first || sameFirstName(pf, first);
  });
  return byFirst.length === 1 ? byFirst[0].key : null;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function teamsIssue(key: string, label: string, issue: string | null): DraftIssue {
  return {
    field: 'games', code: 'teams', key,
    message: issue ?? `${label}: pick the teams`,
    fixes: [{ label: 'Pick the teams', open: 'teams', target: key }, { label: `Leave out ${label}`, apply: { dropKeys: [key] } }],
  };
}

function teamName(keys: string[], players: DraftPlayer[]): string {
  return keys.map(k => players.find(p => p.key === k)?.name.split(' ')[0] ?? '?').join(' & ');
}

/**
 * Builds two teams from spoken names. With exactly one side named, the other side
 * is everyone else. Returns null (plus an issue) when the teams don't add up.
 */
function resolveTeams(
  spoken: [string[], string[]] | null,
  players: DraftPlayer[],
  label: string,
  picked?: [string[], string[]],
): { teams: [string[], string[]] | null; issue: string | null; assumed: boolean } {
  if (players.length !== 4) return { teams: null, issue: null, assumed: false };
  // Picked on the review screen: draft keys, checked like spoken teams.
  if (picked) {
    const keys = new Set(players.map(p => p.key));
    const [a, b] = picked;
    const valid = a.length === 2 && b.length === 2 && [...a, ...b].every(k => keys.has(k)) && new Set([...a, ...b]).size === 4;
    if (valid) return { teams: [a, b], issue: null, assumed: false };
  }
  if (!spoken || (!spoken[0].length && !spoken[1].length)) {
    // Nothing said: the user and the next player vs the other two, like the manual default.
    return { teams: [[players[0].key, players[1].key], [players[2].key, players[3].key]], issue: null, assumed: true };
  }
  const a = spoken[0].map(n => findPlayerKey(n, players));
  const b = spoken[1].map(n => findPlayerKey(n, players));
  if (a.includes(null) || b.includes(null)) {
    return { teams: null, issue: `${label}: couldn't tell who is on which team`, assumed: false };
  }
  let teamA = [...new Set(a as string[])];
  let teamB = [...new Set(b as string[])];
  if (teamA.length && !teamB.length) teamB = players.map(p => p.key).filter(k => !teamA.includes(k));
  if (teamB.length && !teamA.length) teamA = players.map(p => p.key).filter(k => !teamB.includes(k));
  const overlap = teamA.some(k => teamB.includes(k));
  if (overlap || teamA.length !== 2 || teamB.length !== 2) {
    return { teams: null, issue: `${label}: teams need two players each`, assumed: false };
  }
  return { teams: [teamA, teamB], issue: null, assumed: false };
}

/**
 * Turns what was said into the game the app actually plays, and says so:
 * - "$5 a hole" between two players is skins without carryovers (pays the same);
 * - money on best ball in a foursome is a best-ball match (best ball alone is a
 *   stroke game with no bet).
 */
/**
 * The type a game is actually played as, for `n` players ("Stableford for money" is a
 * custom game). The review screen's "start without X" uses these types, so dropping a
 * game must match on them too.
 */
export function playedAsType(g: PlanGame, n: number): PlanGameType {
  return normalizeGame(g, n, []).type;
}

/** A Nassau for 3+ players: everyone plays everyone, front, back and total (one bet on a nine). */
export function multiNassauSpec(holeCount: number) {
  const spec = PRESETS.nassau();
  if (holeCount <= 9) spec.segments = [{ from: 1, to: 9, label: 'Nine' }];
  return spec;
}

function normalizeGame(g: PlanGame, n: number, assumptions: DraftAssumption[], holeCount = 18): PlanGame {
  if (g.type === 'match' && n === 2 && g.perHole) {
    assumptions.push({ field: 'games', message: 'A bet per hole between two players is played as skins with no carryovers' });
    return { ...g, type: 'skins', carryover: false, teams: null, teamScoring: null, perHole: null };
  }
  // Stableford itself carries no money; "a buck a point" means points settle in dollars.
  // Without this the stake was dropped and the game paid nothing.
  if (g.type === 'stableford' && g.stake != null && g.stake > 0) {
    assumptions.push({ field: 'games', message: `Stableford for money is played as points settled at $${g.stake} a point` });
    const spec = PRESETS.stablefordBet();
    if (g.modified) spec.contests = [{ kind: 'vs_par', metric: 'score', table: MODIFIED_STABLEFORD }];
    return { ...g, type: 'custom', custom: planFromSpec({ ...spec, name: g.modified ? 'Modified Stableford' : 'Stableford' }), modified: null };
  }
  // The Nassau calculator only settles two players; with more it paid nothing. With 3+
  // it is played the usual way, everyone against everyone, by the custom engine.
  // "Me and Jack vs Jim and Tim, $5 Nassau": a best-ball (or low total) Nassau between the
  // teams, not everyone against everyone.
  if (g.type === 'nassau' && n === 4 && g.teams && g.teams[0].length && g.teams[1].length) {
    const metric: 'total' | 'best' = g.teamScoring === 'aggregate' ? 'total' : 'best';
    assumptions.push({
      field: 'games',
      message: g.autoPress
        ? `Team Nassau, ${metric === 'total' ? 'low total' : 'best ball'} a man. Presses aren't set up for a team Nassau`
        : `Team Nassau, ${metric === 'total' ? 'low total' : 'best ball'}, a man on each bet`,
    });
    const stake = g.stake ?? STAKE_UNIT.nassau!.default;
    if (g.stake == null) assumptions.push({ field: 'games', message: `No amount said for the Nassau, so it's ${dollars(stake)} a man a bet` });
    const spec = {
      ...PRESETS.nassau(),
      name: 'Team Nassau',
      sides: { kind: 'teams' as const, teams: [g.teams[0], g.teams[1]] },
      contests: [{ kind: 'low_wins' as const, metric, points: 1 }],
      segments: holeCount <= 9 ? [{ from: 1, to: 9, label: 'Nine' }] : FRONT_BACK_TOTAL,
      money: 'per_man' as const,
    };
    return { ...g, type: 'custom', custom: planFromSpec(spec), stake, autoPress: null, carryover: null, teams: null, teamScoring: null };
  }
  if (g.type === 'nassau' && n > 2) {
    assumptions.push({
      field: 'games',
      message: g.autoPress
        ? 'Nassau with more than two players: everyone plays everyone on each bet. Presses only work with two players, so there are none'
        : 'Nassau with more than two players: everyone plays everyone on each bet',
    });
    const stake = g.stake ?? STAKE_UNIT.nassau!.default;
    if (g.stake == null) assumptions.push({ field: 'games', message: `No amount said for Nassau, so it's ${dollars(stake)} a bet` });
    return { ...g, type: 'custom', custom: planFromSpec(multiNassauSpec(holeCount)), stake, autoPress: null, carryover: null };
  }
  if (g.type === 'bestball' && n === 4 && g.stake != null && g.stake > 0) {
    assumptions.push({ field: 'games', message: 'Best ball for money is played as a best-ball match' });
    return { ...g, type: 'match', teamScoring: g.teamScoring ?? 'best' };
  }
  return g;
}

export interface ResolveGamesInput {
  games: PlanGame[];
  players: DraftPlayer[];
  isPro: boolean;
  useNet: boolean;
  generateId: () => string;
  /** Hole numbers of the round (custom games are validated against them). Default 1–18. */
  holes?: number[];
  /** Review-screen choices: swaps, amounts, teams, games left out. */
  overrides?: Pick<DraftOverrides, 'swapGames' | 'stakeFor' | 'teamsFor' | 'dropKeys'>;
  /** The golfer is playing for a beer (or similar): a game with no amount said has no money. */
  noMoney?: boolean;
}

export interface ResolvedGames {
  games: GameConfig[];
  issues: DraftIssue[];
  assumptions: DraftAssumption[];
  /** Games that need Pro; the UI offers the paywall instead of failing. */
  needsPro: PlanGameType[];
  /**
   * Seat order the players must be in. Vegas pairs seats 1+2 against 3+4, so
   * spoken Vegas teams decide the order (the user's team first: seat 1 is the
   * round creator).
   */
  playerOrder: string[] | null;
  /** Game id -> game key (gameKey of the game as played), for edits on the review screen. */
  keys: Record<string, string>;
}

export function resolveGames({
  games, players, isPro, useNet, generateId, holes = Array.from({ length: 18 }, (_, i) => i + 1), overrides = {}, noMoney = false,
}: ResolveGamesInput): ResolvedGames {
  const out: GameConfig[] = [];
  const issues: DraftIssue[] = [];
  const assumptions: DraftAssumption[] = [];
  const needsPro: PlanGameType[] = [];
  let playerOrder: string[] | null = null;
  const keys: Record<string, string> = {};
  const seen = new Set<string>();
  const n = players.length;

  const dropKeys = new Set(overrides.dropKeys ?? []);
  const leaveOut = (key: string, label: string): DraftFix => ({ label: `Leave out ${label}`, apply: { dropKeys: [key] } });
  /** "Play Nines instead · $1 a point" for each game that fits, then "Leave out". */
  const countFixes = (from: PlanGameType, key: string, label: string, stake: number | null): DraftFix[] => [
    ...alternativesFor(from, n).map(to => {
      const s = swapStake(from, to, stake) ?? STAKE_UNIT[to]?.default ?? null;
      return {
        label: `Play ${GAME_LABEL[to]} instead${s ? ` · ${formatStake(to, s)}` : ''}${!isPro && !FREE_GAMES.has(to) ? ' (Pro)' : ''}`,
        apply: { swapGames: { [from]: to } },
      };
    }),
    leaveOut(key, label),
  ];

  for (const said of games) {
    // "Play Nines instead": the swap the golfer picked for this player count.
    const swapTo = overrides.swapGames?.[said.type];
    const swapped: PlanGame = swapTo && swapTo !== said.type
      ? { ...said, type: swapTo, stake: swapStake(said.type, swapTo, said.stake), teamScoring: null, perHole: null, custom: null, modified: null }
      : said;
    if (swapped !== said) {
      assumptions.push({ field: 'games', message: `Playing ${GAME_LABEL[swapped.type]} instead of ${GAME_LABEL[said.type]} (${n} players)` });
    }
    // A copy: the plan is kept and re-resolved on every review-screen change.
    const g = { ...normalizeGame(swapped, n, assumptions, holes.length) };
    const key = gameKey(g);
    // "skins ... and skins carry over" is one game; distinct custom games are not.
    if (seen.has(key)) continue;
    seen.add(key);
    if (dropKeys.has(key) || dropKeys.has(gameKey(said))) continue;
    // A game type from a newer server than this app: say so rather than fail.
    if (!(g.type in PLAYER_COUNTS)) {
      issues.push({
        field: 'games', code: 'needs_update', message: `"${String(g.type)}" needs a newer version of the app`,
        fixes: [{ label: 'Leave it out', apply: { dropKeys: [key] } }],
      });
      continue;
    }
    const label = GAME_LABEL[g.type];
    const name = g.type === 'custom' ? g.custom?.name || label : label;
    // An amount picked on the review screen replaces what was said.
    const picked = overrides.stakeFor?.[key];
    if (picked != null) g.stake = picked;

    if (g.type === 'match' && g.teamScoring && g.teamScoring !== 'best' && n !== 4) {
      issues.push({
        field: 'games', code: 'player_count', key,
        message: n === 1
          ? `${cap(TEAM_SCORING_LABEL[g.teamScoring])} needs two teams of two. It's just you`
          : `${cap(TEAM_SCORING_LABEL[g.teamScoring])} needs two teams of two; you have ${n} players`,
        fixes: n === 1 ? [{ label: 'Just keep score', apply: { dropKeys: [key] } }, { label: 'Add players', open: 'edit' }] : countFixes('match', key, label, null),
      });
      continue;
    }

    if (!PLAYER_COUNTS[g.type].includes(n)) {
      issues.push({
        field: 'games', code: 'player_count', key,
        message: n === 1
          ? `${name} needs someone to play against. It's just you`
          : `${name} needs ${countsText(PLAYER_COUNTS[g.type])} players; you have ${n}`,
        fixes: n === 1
          ? [{ label: 'Just keep score', apply: { dropKeys: [key] } }, { label: 'Add players', open: 'edit' }]
          : g.type === 'custom' ? [leaveOut(key, name)] : countFixes(g.type, key, label, g.stake),
      });
      continue;
    }
    if (!isPro && !FREE_GAMES.has(g.type)) {
      needsPro.push(g.type);
      continue;
    }

    let stake = 0;
    const unit = STAKE_UNIT[g.type];
    if (unit) {
      if (g.stake == null && noMoney) {
        // Playing for a beer: the game is scored, nothing is owed.
        assumptions.push({ field: 'games', message: `${name} with no money` });
      } else if (g.stake == null) {
        stake = unit.default;
        const shown = g.type === 'match' && n === 4
          ? `${dollars(stake)} ${matchUnit({ matchPlayFormat: 'fourball', matchPayout: g.perHole ? 'per_hole' : 'match', teamScoring: g.teamScoring ?? 'best' })}`
          : formatStake(g.type, stake);
        assumptions.push({ field: 'games', message: `${label} at ${shown}. No amount was said` });
      } else if (g.stake === 0 && picked === 0) {
        // "No money" picked on the review screen.
      } else if (!(g.stake > 0) || !Number.isFinite(g.stake)) {
        issues.push({
          field: 'games', code: 'stake_missing', key, message: `${name}: the amount didn't come through`,
          fixes: [{ label: 'Set the amount', open: 'stake', target: key }, leaveOut(key, name)],
        });
        continue;
      } else if (g.stake > MAX_STAKE) {
        issues.push({
          field: 'games', code: 'stake_high', key, message: `${name} at ${dollars(g.stake)}? That's over the $${MAX_STAKE} limit. Check the amount`,
          fixes: [{ label: 'Change the amount', open: 'stake', target: key }, leaveOut(key, name)],
        });
        continue;
      } else {
        stake = Math.round(g.stake * 100) / 100;
      }
    }

    const config: GameConfig = { id: generateId(), type: g.type, stakes: stake, useNet };

    switch (g.type) {
      case 'skins':
        if (g.carryover && !isPro) {
          assumptions.push({ field: 'games', message: 'Skins carryover is a Pro feature, so ties are dropped' });
          config.carryover = false;
        } else {
          config.carryover = g.carryover ?? false;
        }
        break;
      // Wolf pays from the pick the scorekeeper records on each hole (WolfPickBar).
      case 'wolf':
        config.carryover = g.carryover ?? false;
        config.wolfPicks = [];
        break;
      case 'vegas': {
        config.carryover = g.carryover ?? false;
        const t = resolveTeams(g.teams, players, label, overrides.teamsFor?.[key]);
        if (!t.teams) {
          issues.push(teamsIssue(key, label, t.issue));
          continue;
        }
        const [a, b] = t.teams[0].includes('you') || !t.teams[1].includes('you') ? t.teams : [t.teams[1], t.teams[0]];
        playerOrder = [...a, ...b];
        assumptions.push({
          field: 'games',
          message: `Vegas teams: ${teamName(a, players)} vs ${teamName(b, players)}`,
        });
        break;
      }
      case 'nassau':
        config.autoPress = g.autoPress ?? false;
        break;
      case 'stableford':
        config.modifiedStableford = g.modified ?? false;
        break;
      case 'match': {
        if (n === 2) {
          config.matchPlayFormat = 'singles';
        } else {
          const t = resolveTeams(g.teams, players, label, overrides.teamsFor?.[key]);
          if (!t.teams) {
            issues.push(teamsIssue(key, label, t.issue));
            continue;
          }
          config.matchPlayFormat = 'fourball';
          if (g.teamScoring && g.teamScoring !== 'best') config.teamScoring = g.teamScoring;
          if (g.perHole) config.matchPayout = 'per_hole';
          config.matchPlayTeams = [
            { id: 'team-a', name: teamName(t.teams[0], players), playerIds: t.teams[0], color: '#22C55E' },
            { id: 'team-b', name: teamName(t.teams[1], players), playerIds: t.teams[1], color: '#6366F1' },
          ];
          if (t.assumed) {
            assumptions.push({ field: 'games', message: `Match teams: ${teamName(t.teams[0], players)} vs ${teamName(t.teams[1], players)}` });
          }
        }
        break;
      }
      case 'bestball': {
        let teams: Team[];
        if (n === 4) {
          const t = resolveTeams(g.teams, players, label, overrides.teamsFor?.[key]);
          if (!t.teams) {
            issues.push(teamsIssue(key, label, t.issue));
            continue;
          }
          teams = t.teams.map((keys, i) => ({
            id: `team-${i + 1}`, name: teamName(keys, players), playerIds: keys, color: i === 0 ? '#22c55e' : '#3b82f6',
          }));
          if (t.assumed) {
            assumptions.push({ field: 'games', message: `Best ball teams: ${teams[0].name} vs ${teams[1].name}` });
          }
        } else {
          // Not four players: everyone is their own side, as in the manual default.
          teams = players.map((p, i) => ({ id: `team-${i + 1}`, name: p.name, playerIds: [p.key], color: '#22c55e' }));
        }
        config.teams = teams;
        break;
      }
      case 'custom': {
        if (!g.custom) {
          issues.push({
            field: 'games', code: 'custom_invalid', key, message: 'A custom game came through without its rules. Say it again',
            fixes: [{ label: 'Say it again', open: 'edit' }, leaveOut(key, name)],
          });
          continue;
        }
        const r = resolveCustom(g.custom, players.map(p => p.key), spoken => findPlayerKey(spoken, players), useNet, holes);
        if (!r.spec) {
          r.issues.forEach((m, i) => issues.push({
            field: 'games', code: 'custom_invalid', key, message: m,
            // One set of fixes per game, on its last problem.
            fixes: i === r.issues.length - 1 ? [{ label: 'Say it again', open: 'edit' }, leaveOut(key, name)] : undefined,
          }));
          continue;
        }
        config.spec = r.spec;
        config.useNet = r.spec.net;
        break;
      }
      default:
        break;
    }
    keys[config.id] = key;
    out.push(config);
  }

  return { games: out, issues, assumptions, needsPro: [...new Set(needsPro)], playerOrder, keys };
}
