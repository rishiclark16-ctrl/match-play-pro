/**
 * "Say it and play" round builder (3.1).
 *
 * A golfer says something like "Sonoma Golf Club from the blues with Jack, Jim and
 * Tim, skins $5 a hole". That sentence becomes a RoundPlan (what was said), which
 * the resolver turns into a RoundDraft (real course, tee, players and games), which
 * becomes a round.
 *
 * Trust boundary: the plan may come from an AI model, so it carries only words
 * (names, course text, numbers). It never carries database ids. Every id in a
 * draft comes from deterministic matching against the user's own data.
 */

export const PLAN_GAME_TYPES = [
  'skins', 'nassau', 'match', 'stableford', 'bestball',
  'wolf', 'vegas', 'nines', 'defender', 'sixes', 'custom',
] as const;
export type PlanGameType = typeof PLAN_GAME_TYPES[number];

export interface PlanPlayer {
  /** The name as said ("Jack", "Big Mike", "Tim S"). */
  name: string;
  /** Handicap stated in the sentence, if any ("Jim's an 8"). */
  handicap: number | null;
  /** Shots given for the round ("David gets 5 shots"); 0 or missing when none were said. */
  shots?: number;
}

export interface PlanGame {
  type: PlanGameType;
  /**
   * Dollars in the game's natural unit: per skin (skins), per side (nassau),
   * on the match (match play), per point (wolf, vegas, nines, defender, sixes).
   * Null when no amount was said.
   */
  stake: number | null;
  carryover: boolean | null;
  autoPress: boolean | null;
  /** Stableford: modified (negative points) scoring. */
  modified: boolean | null;
  /** Two teams of player names, for match play fourball / best ball. */
  teams: [string[], string[]] | null;
  /**
   * Team match only: how a team's hole score is formed. 'best' = better ball,
   * 'aggregate' = partners' scores added ("low total"), 'best_and_aggregate' =
   * a point for each ("low ball, low total"). Null when not said.
   */
  teamScoring: 'best' | 'aggregate' | 'best_and_aggregate' | null;
  /** Match only: the stake is per hole (or point) up rather than on the match. */
  perHole: boolean | null;
  /** type 'custom' only: the rules, composed from the custom game building blocks. */
  custom: PlanCustomSpec | null;
}

/**
 * A custom game as the planner writes it: the GameSpec building blocks
 * (src/lib/games/custom/types.ts) with players named as said ("me", "Jack"),
 * flattened so every field is always present. The resolver maps names to players
 * and validates the result before anyone can tee off.
 */
export interface PlanCustomSpec {
  name: string;
  sides: {
    kind: 'individual' | 'teams' | 'rotating_teams' | 'one_vs_field';
    teams: string[][] | null;
    rotations: { from: number; to: number; teams: string[][] }[] | null;
    order: string[] | null;
    loneWeight: number | null;
    fieldMetric: 'best' | 'total' | null;
  };
  contests: {
    kind: 'low_wins' | 'rank' | 'vs_par' | 'diff';
    metric: 'score' | 'best' | 'worst' | 'total' | 'vegas' | 'daytona';
    points: number | null;
    table: number[] | null;
    ties: 'share' | 'void' | null;
    parTable: { albatross: number; eagle: number; birdie: number; par: number; bogey: number; double: number; worse: number } | null;
  }[];
  ties: 'halve' | 'carry';
  multipliers: { when: 'winner_birdie' | 'any_birdie' | 'par3' | 'par5' | 'holes'; holes: number[] | null; factor: number }[];
  segments: { from: number; to: number; label: string }[];
  scoring: 'points' | 'holes';
  payout: 'per_point' | 'per_segment';
  money: 'per_man' | 'each_opponent' | null;
  net: boolean | null;
  quota: boolean;
}

export interface RoundPlan {
  course: {
    /** Course as said ("Sonoma Golf Club", "the muni", "Pebble"). */
    query: string | null;
    /** Tee as said ("blues", "tips", "whites", "II"). */
    tee: string | null;
    holes: 9 | 18 | null;
    /** For a 9-hole round: which nine. */
    nine: 'front' | 'back' | null;
  };
  /** Other players, never including the speaker. */
  players: PlanPlayer[];
  /** False only when the speaker says they are not playing (keeping score for others). */
  userPlaying: boolean;
  /** Shots the speaker gets ("I get 3 from Jack"); 0 or missing when none. */
  userShots?: number;
  /** The speaker's own handicap if they said it. */
  userHandicap: number | null;
  games: PlanGame[];
  /** 'full' (default), 'none' (gross / scratch), or a percentage of full handicap. */
  handicaps: { mode: 'full' | 'none' | 'percent'; percent: number | null } | null;
  /** Things the speaker asked for that MATCH cannot set up. Shown, never dropped silently. */
  unsupported: PlanUnsupported[];
}

/**
 * Why something the golfer said wasn't set up. Each reason has its own copy and
 * action on the review screen (src/lib/roundPlan/notes.ts), so a request that doesn't
 * make sense is explained and, where possible, fixed in one tap.
 */
export const UNSUPPORTED_REASONS = [
  /** Not a golf round at all ("order a pizza", "mini golf"). */
  'not_golf',
  /** A game name MATCH doesn't know, with no rules said ("Flamingo"). */
  'unknown_game',
  /** Junk / prop bets added on the scorecard during the round (greenies, sandies, snake). */
  'side_bet',
  /** A game the AI Game Builder (house games) can build, not one sentence (Rabbit, Bingo Bango Bongo). */
  'game_builder',
  /** Needs something the card doesn't record: who hit first, putts, a decision mid-hole (hammer). */
  'in_hole',
  /** A shot-sharing team format (scramble, alternate shot): one score per team. */
  'format',
  /** Something the app can't do yet: 27 holes, strokes given, different tees, pot skins. */
  'limit',
  /** Playing for something other than money (a beer, lunch, pride). */
  'not_money',
  /** Agreed on the tee, nothing to set up (mulligans, gimmes, winter rules). */
  'house_rule',
  /** Two things said that can't both be true ($5 and $10 on the Nassau, net and no handicaps). */
  'conflict',
  /** Too vague or doesn't work in golf as said ("the usual", "highest score wins"). */
  'unclear',
] as const;
export type UnsupportedReason = typeof UNSUPPORTED_REASONS[number];

export interface PlanUnsupported {
  /** Short phrase for what was asked, in the golfer's words ("closest to the pin", "27 holes"). */
  said: string;
  why: UnsupportedReason;
  /** App-side only (never from the server): the sentence's ending, replacing the reason's own. */
  detail?: string;
}

export type PlanSource = 'ai' | 'local';

// ── Draft: the resolved, reviewable round ───────────────────────────────────

export type DraftPlayerKind = 'you' | 'friend' | 'guest';

export interface DraftPlayer {
  /** Local id, stable within the draft (teams reference it). */
  key: string;
  name: string;
  kind: DraftPlayerKind;
  profileId: string | null;
  handicap: number | null;
  /** Name as said, when it differs from the matched friend's name. */
  saidAs: string | null;
  /** Exactly what was said for this player ("" for the user). Key for review overrides. */
  spoken: string;
  /** Other friends this name could have meant; the user can switch. */
  alternatives: { profileId: string; name: string; handicap: number | null }[];
  /** Shots given for the round, as said; the round then uses these instead of handicaps. */
  shots?: number;
}

/** Something the resolver decided on the user's behalf. Shown as a tappable chip. */
export interface DraftAssumption {
  field: 'course' | 'tee' | 'holes' | 'players' | 'games' | 'handicaps';
  message: string;
}

/** Choices the user made on the review screen. Re-running buildDraft with them is how edits apply. */
export interface DraftOverrides {
  /** Picked from the course search (CourseCandidate from courseMatch). */
  course?: import('./courseMatch').CourseCandidate;
  teeName?: string;
  /** Spoken name (lower-case) -> friend profile id, or null to keep them a guest. */
  friendFor?: Record<string, string | null>;
  /** Games the user chose to leave out, by type (e.g. Pro games on a free account). */
  dropGames?: PlanGameType[];
  /** Games the user chose to leave out, by game key (gameKey(): type, or "custom:<name>"). */
  dropKeys?: string[];
  /** Play a different game for the player count ("Play Nines instead"), by type said. */
  swapGames?: Partial<Record<PlanGameType, PlanGameType>>;
  /** Amount the user set on the review screen, by game key. */
  stakeFor?: Record<string, number>;
  /** Teams picked on the review screen, by game key: two lists of draft player keys. */
  teamsFor?: Record<string, [string[], string[]]>;
  /** Issue keys the user looked at and kept ("Keep $5", "Looks right"). */
  acknowledged?: string[];
  /** "Count me in": the speaker plays after all. */
  userPlaying?: boolean;
  /** "Use full handicaps" when the percentage said doesn't work. */
  handicaps?: 'full';
}

/**
 * One tap that resolves an issue or note. `apply` re-runs the draft with those
 * overrides; `open` asks the screen to open something (a sheet, the composer,
 * the Game Builder, the paywall).
 */
export interface DraftFix {
  label: string;
  apply?: DraftOverrides;
  open?: 'edit' | 'course' | 'stake' | 'teams' | 'builder' | 'paywall' | 'tournament';
  /** For open 'stake' / 'teams': the game key. For 'builder': the text to start from. */
  target?: string;
}

export type IssueCode =
  | 'course' | 'player_ambiguous' | 'not_playing' | 'no_players' | 'player_limit' | 'handicap_percent'
  | 'player_count' | 'teams' | 'stake_missing' | 'stake_high' | 'stake_unsaid' | 'custom_invalid'
  | 'needs_update' | 'conflict' | 'unclear';

/** Something that must be fixed before the round can start. */
export interface DraftIssue {
  field: 'course' | 'tee' | 'players' | 'games';
  message: string;
  code?: IssueCode;
  /** Stable id, so "Keep as shown" survives re-resolving. Set for acknowledgeable issues. */
  key?: string;
  fixes?: DraftFix[];
}

/** Something said that wasn't set up, explained, with what to do instead. Never blocks. */
export interface DraftNote {
  said: string;
  why: UnsupportedReason;
  /** One sentence: why it isn't set up and what happens instead. */
  message: string;
  fixes: DraftFix[];
}
