/**
 * Deterministic backend data + PostgREST handling, shared by the browser QA suite
 * (tests/qa/mockBackend.ts, via Playwright routes) and the native iOS suite
 * (tests/native/server.ts, a real HTTP server the simulator app talks to).
 * A signed-in user, four friends, a live round, a finished round and the Sonoma GC
 * course card. Pure: no Playwright, no Node APIs.
 */
export const UID = 'u-sam';
export const R_LIVE = '11111111-1111-1111-1111-111111111111';
export const R_DONE = '22222222-2222-2222-2222-222222222222';
/** Tournament fixture (BackendOptions.tournament): Sam's live round + a second group. */
export const T_ID = '55555555-5555-5555-5555-555555555555';
export const R_T2 = '66666666-6666-6666-6666-666666666666';
export const T_CODE = 'CUP427';
const now = new Date('2026-11-23T15:00:00Z').toISOString();

const pars = [4, 5, 4, 3, 4, 4, 3, 5, 4, 4, 4, 3, 5, 4, 4, 3, 4, 5];
const si = [9, 3, 13, 17, 1, 11, 15, 5, 7, 10, 4, 18, 2, 12, 8, 16, 14, 6];
const yards = [366, 512, 401, 168, 432, 377, 154, 541, 388, 395, 418, 142, 528, 371, 402, 189, 356, 519];
export const holeInfo = pars.map((par, i) => ({ number: i + 1, par, handicap: si[i], yardage: yards[i] }));

const people = [
  { pid: 'p1', name: 'Sam Carter', hcp: 8.4, profile: UID },
  { pid: 'p2', name: 'Jack Turner', hcp: 12.1, profile: 'u-jack' },
  { pid: 'p3', name: 'James Reid', hcp: 6.3, profile: 'u-james' },
  { pid: 'p4', name: 'Tim Shaw', hcp: 17.8, profile: 'u-tim' },
];
const gross: Record<string, number[]> = {
  p1: [4, 5, 4, 3, 5, 4, 3, 5, 4, 3, 5, 3, 5, 4, 4, 3, 4, 5],
  p2: [5, 5, 5, 4, 4, 5, 3, 6, 5, 5, 4, 4, 6, 5, 5, 4, 4, 6],
  p3: [4, 4, 4, 3, 4, 5, 4, 5, 4, 4, 4, 3, 5, 4, 4, 3, 5, 5],
  p4: [6, 6, 5, 3, 5, 6, 4, 6, 5, 5, 5, 4, 6, 5, 6, 4, 5, 6],
};
const games = [
  { id: 'g1', type: 'match', stakes: 20, useNet: true, matchPlayFormat: 'fourball', matchPlayTeams: [
    { id: 'team-a', name: 'Sam & Jack', playerIds: ['p1', 'p2'], color: '#22C55E' },
    { id: 'team-b', name: 'James & Tim', playerIds: ['p3', 'p4'], color: '#6366F1' },
  ] },
  { id: 'g2', type: 'sixes', stakes: 2, useNet: true },
];
const round = (id: string, status: string, gameList: unknown[] = games) => ({
  id, course_name: 'Sonoma GC (II)', course_id: null, holes: 18, hole_info: holeInfo, stroke_play: true, match_play: true,
  stakes: 20, slope: 136, rating: 72.7, status, created_at: now, updated_at: now, join_code: 'FARE42', created_by: UID,
  scorekeeper_ids: [UID], games: gameList, teams: null, handicap_mode: 'auto', tee_sets: null, mixed_tees: false, stableford: false, modified_stableford: false,
});
const playersFor = (rid: string) => people.map((p, i) => ({
  id: p.pid, name: p.name, handicap: p.hcp, profile_id: p.profile, order_index: i, round_id: rid,
  is_ghost: false, manual_strokes: null, team_id: null, tee_set_id: null, created_at: now, profiles: { avatar_url: null },
}));
/** The other group in the tournament fixture: four players, eleven holes in. */
const group2 = [
  { pid: 'q1', name: 'Ben Ortiz', hcp: 4.2 },
  { pid: 'q2', name: 'Chris Lee', hcp: 10.5 },
  { pid: 'q3', name: 'Dan Moss', hcp: 14.0 },
  { pid: 'q4', name: 'Eli Park', hcp: 2.1 },
];
const gross2: Record<string, number[]> = {
  q1: [4, 5, 4, 3, 4, 4, 3, 5, 4, 4, 4, 3, 5, 4, 4, 3, 4, 5],
  q2: [5, 6, 4, 3, 5, 5, 3, 5, 5, 4, 5, 3, 6, 4, 5, 3, 4, 6],
  q3: [5, 6, 5, 4, 5, 5, 4, 6, 5, 5, 4, 4, 6, 5, 5, 4, 5, 6],
  q4: [4, 4, 4, 3, 4, 4, 3, 5, 4, 4, 4, 3, 5, 4, 4, 3, 4, 5],
};
export function tournamentTables(nowIso: string) {
  return {
    tournament: { id: T_ID, name: 'Saturday Cup', created_by: UID, format: 'net', entry_fee: 20, payouts: [0.5, 0.3, 0.2],
      join_code: T_CODE, status: 'active', created_at: nowIso },
    round: { ...round(R_T2, 'active', []), join_code: 'GRN734', created_by: 'u-ben', scorekeeper_ids: ['u-ben'], tournament_id: T_ID },
    players: group2.map((p, i) => ({ id: p.pid, name: p.name, handicap: p.hcp, profile_id: null, order_index: i, round_id: R_T2,
      is_ghost: false, manual_strokes: null, team_id: null, tee_set_id: null, created_at: now, profiles: { avatar_url: null } })),
    scores: Object.entries(gross2).flatMap(([pid, arr]) => arr.slice(0, 11).map((strokes, i) => ({
      id: `${R_T2}-${pid}-${i + 1}`, player_id: pid, round_id: R_T2, hole_number: i + 1, strokes, created_at: now, updated_at: now,
    }))),
  };
}
const scoresFor = (rid: string, through: number) => Object.entries(gross).flatMap(([pid, arr]) => arr.slice(0, through).map((strokes, i) => ({
  id: `${rid}-${pid}-${i + 1}`, player_id: pid, round_id: rid, hole_number: i + 1, strokes, created_at: now, updated_at: now,
})));

export const SENTENCE = 'Sonoma Golf Club from the blues. Me and Jack vs Jim and Tim, $20 match, and sixes for 2 a point';
const plan = {
  course: { query: 'Sonoma Golf Club', tee: 'blues', holes: null, nine: null },
  players: [{ name: 'Jack', handicap: null }, { name: 'Jim', handicap: null }, { name: 'Tim', handicap: null }],
  userPlaying: true, userHandicap: null,
  games: [
    { type: 'match', stake: 20, carryover: null, autoPress: null, modified: null, teams: [['me', 'Jack'], ['Jim', 'Tim']], teamScoring: 'best', perHole: false, custom: null },
    { type: 'sixes', stake: 2, carryover: null, autoPress: null, modified: null, teams: null, teamScoring: null, perHole: null, custom: null },
  ],
  handicaps: null, unsupported: [],
};
const SONOMA = { id: 'cdx8ze6s', club_name: 'Sonoma Gc', course_name: 'Sonoma Gc', location: { city: 'Sonoma', state: 'CA', country: 'United States' } };
const tees = ([['I', 7076, 138, 74.6], ['II', 6652, 136, 72.7], ['III', 6128, 133, 70.1], ['IV', 5229, 115, 65.6]] as const).map(([tee_name, total_yards, slope_rating, course_rating]) => ({
  tee_name, total_yards, slope_rating, course_rating, number_of_holes: 18, par_total: 72,
  holes: holeInfo.map(h => ({ par: h.par, yardage: h.yardage, handicap: h.handicap })),
}));

export interface BackendOptions {
  tier?: 'pro' | 'free';
  /** false: the AI planner fails, so /play must fall back to the offline parser. */
  ai?: boolean;
  /** false: no stored session, so the app shows the sign-in screen. */
  signedIn?: boolean;
  /** What the AI planner returns, instead of the default Sonoma foursome plan. */
  plan?: unknown;
  /** Merged into the live and finished rounds' team match (e.g. { teamScoring: 'aggregate' }). */
  match?: Record<string, unknown>;
  /** Replaces the live and finished rounds' games. */
  games?: unknown[];
  /** 'down': auth requests fail with 503 (backend paused). 'hang': they never answer,
   *  and the saved session is expired so launch has to refresh it. */
  auth?: 'down' | 'hang';
  /** Rows returned by the get_watch_party_messages RPC (watch-party chat). */
  watchMessages?: Record<string, unknown>[];
  /** false: a brand-new account that hasn't been through onboarding. */
  onboarded?: boolean;
  /** false: this phone and profile have seen no tutorials, so they show. */
  tutorialsSeen?: boolean;
  /** Tim Shaw is a guest (added by name, no account) in the live round. */
  guestTim?: boolean;
  /** Password the sign-in form must use (native suite). Default golf1234. */
  password?: string;
  /** true: Sam owns a golf group ("Saturday Skins") with the foursome in it. */
  groups?: boolean;
  /** true (with groups): the group already has a house game ("Saturday Nassau"). */
  houseGame?: boolean;
  /** true: Sam has one saved AI game format ("Saturday Nassau"). */
  formats?: boolean;
  /** true: the live round is in "Saturday Cup" (net, $20 entry) with a second group of four. */
  tournament?: boolean | 'full';
}

/** 'full' tournament: best-ball pairs, field skins, closest to the pin, Ryder Cup sides, a league, a post. */
export const FULL_TOURNAMENT_SETTINGS = {
  teams: { mode: 'pairs', scoring: 'best_ball', counts: 1, alsoIndividual: true },
  skins: { fee: 5, net: true },
  contests: [{ id: 'ctp', type: 'ctp', holes: 'par3s', prize: 10, winners: { 4: 'n:eli park' } }],
  ryder: { on: true, nameA: 'Tuesday', nameB: 'Thursday', sides: { 'n:ben ortiz': 'A', 'n:chris lee': 'A', 'n:dan moss': 'B', 'n:eli park': 'B' } },
  series: 'Sonoma Winter League',
};

/** What the AI Game Builder's parser (parse-house-game) returns: $5 Nassau, auto-press 2 down, birdie bonus. */
export const HOUSE_GAME_PRIMITIVES = [
  { id: 'format_nassau', value: null, confidence: 'high' },
  { id: 'settlement_unit_value', value: 5, confidence: 'high' },
  { id: 'press_auto_x_down', value: 2, confidence: 'high' },
  { id: 'bonus_birdie_unit', value: null, confidence: 'medium' },
];
export const GROUP_ID = '33333333-3333-3333-3333-333333333333';
export const FORMAT_ID = '44444444-4444-4444-4444-444444444444';


function filterRows(rows: Record<string, unknown>[], url: string) {
  const params = new URL(url).searchParams;
  let out = rows;
  for (const [key, value] of params) {
    if (['select', 'order', 'limit', 'offset', 'or', 'and', 'on_conflict', 'columns'].includes(key)) continue;
    const m = /^(eq|neq|in|is)\.(.*)$/.exec(value);
    if (!m) continue;
    const [, op, raw] = m;
    out = out.filter(r => {
      if (!(key in r)) return true;
      const v = r[key] == null ? 'null' : String(r[key]);
      if (op === 'eq' || op === 'is') return v === raw;
      if (op === 'neq') return v !== raw;
      return raw.replace(/^\(|\)$/g, '').split(',').map(s => s.replace(/"/g, '')).includes(v);
    });
  }
  return out;
}


export type Write = { table: string; method: string; body: unknown };

export interface MockRequest { url: string; method: string; accept?: string; body: unknown }
/** null = never answer (a hung server). */
export type MockResponse = { status: number; json: unknown; headers?: Record<string, string> } | null;

export function buildState(opts: BackendOptions = {}) {
  const tier = opts.tier ?? 'pro';
  const profile = {
    id: UID, full_name: 'Sam Carter', email: 'sam@example.com', handicap: 8.4, has_onboarded: opts.onboarded ?? true, subscription_tier: tier,
    tutorials_seen: opts.tutorialsSeen === false ? [] : ['app', 'scorecard', 'ai_builder'],
    friend_code: 'SAM8', avatar_url: null, tee_preference: null, home_course_name: 'Sonoma GC', phone: null,
  };
  const friendProfiles = [
    { id: 'u-jack', full_name: 'Jack Turner', handicap: 12.1, avatar_url: null, friend_code: 'JACK1', home_course_name: null },
    { id: 'u-james', full_name: 'James Reid', handicap: 6.3, avatar_url: null, friend_code: 'JIM22', home_course_name: null },
    { id: 'u-tim', full_name: 'Tim Shaw', handicap: 17.8, avatar_url: null, friend_code: 'TIM9', home_course_name: null },
    { id: 'u-mike', full_name: 'Michael Brooks', handicap: 9.0, avatar_url: null, friend_code: 'MIKE4', home_course_name: null },
  ];
  const user = { id: UID, email: profile.email, app_metadata: {}, user_metadata: { full_name: profile.full_name }, aud: 'authenticated', role: 'authenticated', created_at: '2026-01-01T00:00:00Z' };
  const expiresAt = opts.auth === 'hang' ? Math.floor(Date.now() / 1000) - 3600 : Math.floor(Date.now() / 1000) + 3600;
  const session = { access_token: 'x', refresh_token: 'y', expires_at: expiresAt, expires_in: 3600, token_type: 'bearer', user };
  const tables: Record<string, Record<string, unknown>[]> = {
    rounds: (() => {
      const g = opts.games ?? (opts.match ? games.map(x => (x.type === 'match' ? { ...x, ...opts.match } : x)) : games);
      return [round(R_LIVE, 'active', g), round(R_DONE, 'complete', g)];
    })(),
    players: [...playersFor(R_LIVE).map(p => (opts.guestTim && p.id === 'p4' ? { ...p, profile_id: null } : p)), ...playersFor(R_DONE)],
    scores: [...scoresFor(R_LIVE, 12), ...scoresFor(R_DONE, 18)],
    profiles: [profile, ...friendProfiles],
    friendships: friendProfiles.map(f => ({ id: `fs-${f.id}`, user_id: UID, friend_id: f.id, status: 'accepted', created_at: now, accepted_at: now })),
    golf_groups: opts.groups ? [{ id: GROUP_ID, name: 'Saturday Skins', description: null, owner_id: UID, created_at: now, updated_at: now }] : [],
    group_members: opts.groups
      ? [UID, 'u-jack', 'u-james', 'u-tim'].map((pid, i) => ({ id: `gm-${i}`, group_id: GROUP_ID, profile_id: pid, guest_name: null, guest_handicap: null, order_index: i, created_at: now }))
      : [],
    house_games: opts.groups && opts.houseGame
      ? [{ id: 'hg-1', group_id: GROUP_ID, owner_id: UID, name: 'Saturday Nassau', description: '$5 Nassau, auto press when 2 down',
          active_primitives: HOUSE_GAME_PRIMITIVES.slice(0, 3).map(p => ({ id: p.id, value: p.value })), version: 1, created_at: now, updated_at: now }]
      : [],
    personal_game_formats: opts.formats
      ? [{ id: FORMAT_ID, owner_id: UID, name: 'Saturday Nassau', description: '$5 Nassau, auto press when 2 down',
          active_primitives: HOUSE_GAME_PRIMITIVES.slice(0, 3).map(p => ({ id: p.id, value: p.value })), is_public: false, version: 1, created_at: now, updated_at: now }]
      : [],
    tournaments: [],
    tournament_posts: [] as unknown[],
    subscriptions: tier === 'pro' ? [{ user_id: UID, status: 'active', tier: 'pro', product_id: 'dev.matchgolf.pro_annual', expires_at: '2027-12-31T00:00:00Z' }] : [],
  };
  if (opts.tournament) {
    const t = tournamentTables(new Date().toISOString());
    tables.tournaments = [opts.tournament === 'full' ? { ...t.tournament, settings: FULL_TOURNAMENT_SETTINGS } : t.tournament];
    if (opts.tournament === 'full') tables.tournament_posts = [{ id: 'post-1', tournament_id: T_ID, author_id: 'u-ben', author_name: 'Ben Ortiz', body: 'Birdie on 4 and still lost the hole. Brutal field.', created_at: new Date(Date.now() - 600_000).toISOString() }];
    tables.rounds[0].tournament_id = T_ID;
    tables.rounds.push(t.round);
    tables.players.push(...t.players);
    tables.scores.push(...t.scores);
  }
  return { opts, tier, user, session, tables, writes: [] as Write[] };
}
export type MockState = ReturnType<typeof buildState>;

/** Answers one Supabase request (auth, functions, RPC, REST) from the state. */
export function handleRequest(state: MockState, req: MockRequest): MockResponse {
  const { opts, tier, user, session, tables } = state;
  const u = req.url;
  const method = req.method;
  const one = (req.accept || '').includes('vnd.pgrst.object');
  const ok = (json: unknown, status = 200, headers?: Record<string, string>) => ({ status, json, headers });
  if (u.includes('/auth/v1/')) {
    if (opts.auth === 'hang') return null; // never answered: the app must not wait forever
    if (opts.auth === 'down') return ok({ message: 'Service Unavailable' }, 503);
    if (u.includes('/logout')) return ok({}, 204);
    if (u.includes('grant_type=password')) {
      const b = (req.body ?? {}) as { email?: string; password?: string };
      if (b.password !== (opts.password ?? 'golf1234')) return ok({ error: 'invalid_grant', error_description: 'Invalid login credentials', code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400);
      opts.signedIn = true; // later /user and refresh calls now succeed
      return ok(session);
    }
    if (opts.signedIn === false && !u.includes('grant_type')) return ok({ error: 'not signed in' }, 401);
    return ok(u.includes('/user') ? user : session);
  }
  if (u.includes('/functions/v1/plan-round')) {
    return opts.ai === false ? ok({ error: 'model_error' }, 502) : ok({ plan: opts.plan ?? plan });
  }
  if (u.includes('/functions/v1/golf-course-lookup')) {
    const q = new URL(u).searchParams;
    if (q.get('action') === 'details') return ok({ course: { ...SONOMA, tees: { male: tees } } });
    return ok({ courses: (q.get('query') || '').toLowerCase() === 'sonoma' ? [SONOMA] : [] });
  }
  if (u.includes('/functions/v1/parse-house-game')) return ok({ primitives: HOUSE_GAME_PRIMITIVES });
  if (u.includes('/functions/v1/plan-tournament')) return ok({ draft: {
    name: 'Saturday Cup', format: 'net', entryFee: 20, fieldSize: 16, notes: ['Calcutta (collect it off the app)'],
    config: { flights: 2, teams: { mode: 'pairs', scoring: 'best_ball', counts: 1, alsoIndividual: false }, skins: { fee: 5, net: true },
      contests: [{ id: 'ctp0', type: 'ctp', holes: 'par3s', prize: 10, winners: {} }] },
  } });
  if (u.includes('/functions/v1/')) return ok({});
  if (u.includes('/rest/v1/rpc/get_watch_party_stats')) {
    const m = opts.watchMessages ?? [];
    return ok(m.length ? [{ spectator_count: 2, message_count: m.length, first_message_body: m[0].body ?? null, first_message_author: m[0].author_name ?? null }] : []);
  }
  if (u.includes('/rest/v1/rpc/get_watch_party_messages')) return ok(opts.watchMessages ?? []);
  if (u.includes('/rest/v1/rpc/lookup_round_by_join_code')) {
    const code = String((req.body as { code?: string } | null)?.code ?? '').toUpperCase();
    const r = tables.rounds.find(x => x.id === R_LIVE);
    return ok(code === 'FARE42' && r ? [{ id: r.id, course_name: r.course_name, status: r.status }] : []);
  }
  // Tournaments (P3.31): link a round by code, and the board across linked rounds.
  if (u.includes('/rest/v1/rpc/lookup_tournament') || u.includes('/rest/v1/rpc/set_round_tournament')) {
    const b = (req.body ?? {}) as { code?: string; p_round?: string };
    const t = (tables.tournaments ?? []).find(x => x.join_code === String(b.code ?? '').toUpperCase());
    if (u.includes('lookup_tournament')) return ok(t ? [t] : []);
    state.writes.push({ table: 'rpc/set_round_tournament', method, body: req.body });
    const r = tables.rounds.find(x => x.id === b.p_round);
    if (!t || !r) return ok({ message: 'tournament not found' }, 400);
    r.tournament_id = t.id;
    return ok(t.id);
  }
  if (u.includes('/rest/v1/rpc/get_tournament_board')) {
    const id = ((req.body ?? {}) as { t?: string }).t;
    const t = (tables.tournaments ?? []).find(x => x.id === id);
    if (!t) return ok(null);
    const rounds = tables.rounds.filter(r => r.tournament_id === id);
    const ids = new Set(rounds.map(r => r.id));
    const players = tables.players.filter(p => ids.has(p.round_id as string));
    const pids = new Set(players.map(p => p.id));
    const rids = new Set(rounds.map(r => r.id));
    return ok({ tournament: t, rounds, players, scores: tables.scores.filter(x => pids.has(x.player_id as string) && rids.has(x.round_id)) });
  }
  if (u.includes('/rest/v1/rpc/list_open_seats')) {
    const open = tables.players.filter(p => p.round_id === R_LIVE && !p.profile_id && !p.is_ghost);
    return ok(open.map(p => ({ round_id: R_LIVE, player_id: p.id, name: p.name })));
  }
  if (u.includes('/rest/v1/rpc/claim_guest_seat')) {
    state.writes.push({ table: 'rpc/claim_guest_seat', method, body: req.body });
    const seat = tables.players.find(p => p.id === (req.body as { seat?: string } | null)?.seat);
    if (!seat || seat.profile_id) return ok({ message: 'seat taken' }, 400);
    seat.profile_id = UID;
    return ok(R_LIVE);
  }
  if (u.includes('/rest/v1/rpc/') && method === 'POST') {
    state.writes.push({ table: `rpc/${u.split('/rpc/')[1].split('?')[0]}`, method, body: req.body });
  }
  if (u.includes('/rest/v1/rpc/')) return ok(/subscription|is_pro/.test(u) ? { is_pro: tier === 'pro', tier } : []);
  const m = u.match(/\/rest\/v1\/([a-z_]+)/);
  if (m) {
    if (method !== 'GET' && method !== 'HEAD') {
      state.writes.push({ table: m[1], method, body: req.body });
      // PATCH returns the updated rows, like PostgREST with return=representation.
      if (method === 'PATCH' && req.body && typeof req.body === 'object') {
        const rows = filterRows(tables[m[1]] ?? [], u);
        for (const row of rows) Object.assign(row, req.body);
        if (one) return rows[0] ? ok(rows[0]) : ok({ code: 'PGRST116' }, 406);
        return ok(rows);
      }
      // POST inserts (or upserts) the rows and returns them, like PostgREST
      // with return=representation, so the app can read back what it saved.
      if (method === 'POST' && req.body && typeof req.body === 'object') {
        const table = (tables[m[1]] ??= []);
        const incoming = (Array.isArray(req.body) ? req.body : [req.body]) as Record<string, unknown>[];
        const saved = incoming.map(r => {
          const row = { id: r.id ?? crypto.randomUUID(), created_at: new Date().toISOString(), ...r };
          const i = table.findIndex(x => x.id === row.id);
          if (i >= 0) Object.assign(table[i], row); else table.push(row);
          return row;
        });
        if (one) return ok(saved[0], 201);
        return ok(saved, 201);
      }
      return ok([], 201);
    }
    const rows = filterRows(tables[m[1]] ?? [], u);
    if (one) return rows[0] ? ok(rows[0]) : ok({ code: 'PGRST116' }, 406);
    return ok(rows, 200, { 'content-range': `0-${Math.max(rows.length - 1, 0)}/${rows.length}` });
  }
  return ok({});
}

/**
 * Another group saves a score (the native /__score endpoint, the browser pushScore).
 * Returns the tournament topic and frame to push, like the production trigger
 * (migration 20261222100000: the message carries the score), or null when the round isn't in a tournament.
 */
export function saveOtherGroupScore(state: MockState, b: { player_id?: string; hole_number?: number; strokes?: number }):
  { ok: false } | { ok: true; topic: string | null; frame: ((arrays: boolean) => string) | null } {
  const player = state.tables.players.find(p => p.id === b.player_id);
  if (!player || !b.hole_number || !b.strokes) return { ok: false };
  const roundId = player.round_id as string;
  const id = `${roundId}-${b.player_id}-${b.hole_number}`;
  const at = new Date().toISOString();
  const existing = state.tables.scores.find(x => x.id === id);
  if (existing) existing.strokes = b.strokes;
  else state.tables.scores.push({ id, player_id: b.player_id, round_id: roundId, hole_number: b.hole_number, strokes: b.strokes, created_at: at, updated_at: at });
  const t = state.tables.rounds.find(r => r.id === roundId)?.tournament_id as string | undefined;
  if (!t) return { ok: true, topic: null, frame: null };
  const topic = `realtime:tournament:${t}`;
  const payload = { type: 'broadcast', event: 'scores', payload: { round_id: roundId, op: existing ? 'UPDATE' : 'INSERT', id, player_id: b.player_id, hole_number: b.hole_number, strokes: b.strokes } };
  return { ok: true, topic, frame: (arrays: boolean) => phxFrame(arrays, { topic, event: 'broadcast', payload }) };
}

/** Phoenix (Realtime) reply to a client message, or null when none is due. */
type PhxMsg = { topic?: string; event?: string; ref?: string | null; join_ref?: string | null; payload?: { config?: { postgres_changes?: Record<string, unknown>[] } } };

/** Reads a Phoenix frame: realtime-js 2.x sends arrays [join_ref, ref, topic, event, payload] (vsn 2.0.0), older ones objects. */
export function parsePhx(raw: string): { msg: PhxMsg; arrays: boolean } | null {
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return null; }
  if (Array.isArray(v)) {
    const [join_ref, ref, topic, event, payload] = v as [string | null, string | null, string, string, PhxMsg['payload']];
    return { msg: { join_ref, ref, topic, event, payload }, arrays: true };
  }
  return v && typeof v === 'object' ? { msg: v as PhxMsg, arrays: false } : null;
}

/** A server frame in the client's format. */
export function phxFrame(arrays: boolean, f: { topic: string; event: string; ref?: string | null; join_ref?: string | null; payload: unknown }): string {
  return arrays
    ? JSON.stringify([f.join_ref ?? null, f.ref ?? null, f.topic, f.event, f.payload])
    : JSON.stringify({ topic: f.topic, event: f.event, ref: f.ref ?? null, join_ref: f.join_ref ?? null, payload: f.payload });
}

export function realtimeReply(raw: string): string | null {
  const parsed = parsePhx(raw);
  if (!parsed) return null;
  const { msg, arrays } = parsed;
  if (msg.event !== 'phx_join' && msg.event !== 'heartbeat' && msg.event !== 'access_token') return null;
  const changes = (msg.payload?.config?.postgres_changes ?? []).map((c, i) => ({ ...c, id: i + 1 }));
  return phxFrame(arrays, {
    topic: msg.topic ?? '', event: 'phx_reply', ref: msg.ref, join_ref: msg.join_ref,
    payload: { status: 'ok', response: msg.event === 'phx_join' ? { postgres_changes: changes } : {} },
  });
}
