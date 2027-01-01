/**
 * Core journeys, tapped through like a golfer would, with what the app writes
 * checked as well as what it shows. Phone sizes only (iPad uses the same flows).
 */
import { test, expect } from '@playwright/test';
import { mockBackend, R_DONE, R_LIVE, SENTENCE, UID } from './mockBackend';
import { PRESETS } from '../../src/lib/games/custom/presets';
import { planFromSpec } from '../../src/lib/roundPlan/customPlan';

test.beforeEach(({}, info) => {
  test.skip(info.project.name === 'ipad', 'journeys run on phone sizes');
});

test('say it and play: sentence to a live round', async ({ page }) => {
  const backend = await mockBackend(page);
  await page.goto('/play');
  await page.getByLabel('Describe your round').fill(SENTENCE);
  await page.getByRole('button', { name: 'Set it up' }).click();

  // The review shows exactly what was understood.
  await expect(page.getByText('Sonoma GC').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: /II tees/ })).toBeVisible();
  await expect(page.getByText('James Reid')).toBeVisible();
  await expect(page.getByText(/you said “Jim”/)).toBeVisible();
  await expect(page.getByText('$20 a man on the match')).toBeVisible();
  await expect(page.getByText('$2 a six, a man')).toBeVisible();
  await expect(page.getByText(/No "blues" tee on this card/)).toBeVisible();

  await page.getByRole('button', { name: 'Tee off' }).click();
  await expect(page).toHaveURL(/\/round\/[0-9a-f-]{36}$/);

  const round = backend.writes.find(w => w.table === 'rounds')?.body as Record<string, unknown>;
  const players = backend.writes.find(w => w.table === 'players')?.body as { id: string; name: string; profile_id: string | null }[];
  expect(round.course_name).toBe('Sonoma GC (II)');
  expect(round.slope).toBe(136);
  expect(players.map(p => [p.name, p.profile_id])).toEqual([
    ['Sam Carter', 'u-sam'], ['Jack Turner', 'u-jack'], ['James Reid', 'u-james'], ['Tim Shaw', 'u-tim'],
  ]);
  const games = round.games as { type: string; stakes: number; matchPlayTeams?: { playerIds: string[] }[] }[];
  expect(games.map(g => [g.type, g.stakes])).toEqual([['match', 20], ['sixes', 2]]);
  // Team members are the inserted player ids, not the setup screen's.
  const ids = players.map(p => p.id);
  expect(games[0].matchPlayTeams?.map(t => t.playerIds)).toEqual([[ids[0], ids[1]], [ids[2], ids[3]]]);
});

test('low total, $5 a hole: the 2 v 2 game where partners add their scores', async ({ page }) => {
  const said = 'Me and Jack vs Jim and Tim, we add both scores and the lower total wins the hole, five bucks a hole';
  const backend = await mockBackend(page, {
    plan: {
      course: { query: 'Sonoma Golf Club', tee: 'II', holes: null, nine: null },
      players: [{ name: 'Jack', handicap: null }, { name: 'Jim', handicap: null }, { name: 'Tim', handicap: null }],
      userPlaying: true, userHandicap: null,
      games: [{ type: 'match', stake: 5, carryover: null, autoPress: null, modified: null, teams: [['me', 'Jack'], ['Jim', 'Tim']], teamScoring: 'aggregate', perHole: true, custom: null }],
      handicaps: null, unsupported: [],
    },
  });
  await page.goto('/play');
  await page.getByLabel('Describe your round').fill(said);
  await page.getByRole('button', { name: 'Set it up' }).click();

  await expect(page.getByText(/low total/).first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('$5 a hole, a man')).toBeVisible();
  await expect(page.getByText(/Sam & Jack vs James & Tim/)).toBeVisible();

  await page.getByRole('button', { name: 'Tee off' }).click();
  await expect(page).toHaveURL(/\/round\/[0-9a-f-]{36}$/);
  const round = backend.writes.find(w => w.table === 'rounds')?.body as { games: Record<string, unknown>[] };
  expect(round.games).toHaveLength(1);
  expect(round.games[0]).toMatchObject({
    type: 'match', stakes: 5, matchPlayFormat: 'fourball', teamScoring: 'aggregate', matchPayout: 'per_hole',
  });
});

test('custom game: Daytona is set up from its rules and saved with the real player ids', async ({ page }) => {
  const daytona = planFromSpec(PRESETS.daytona([['me', 'Jack'], ['Jim', 'Tim']]));
  const backend = await mockBackend(page, {
    plan: {
      course: { query: 'Sonoma Golf Club', tee: 'II', holes: null, nine: null },
      players: [{ name: 'Jack', handicap: null }, { name: 'Jim', handicap: null }, { name: 'Tim', handicap: null }],
      userPlaying: true, userHandicap: null,
      games: [{ type: 'custom', stake: 0.25, carryover: null, autoPress: null, modified: null, teams: null, teamScoring: null, perHole: null, custom: daytona }],
      handicaps: null, unsupported: [],
    },
  });
  await page.goto('/play');
  await page.getByLabel('Describe your round').fill('Daytona, me and Jack vs Jim and Tim, a quarter a point');
  await page.getByRole('button', { name: 'Set it up' }).click();

  // The rules the golfer confirms are generated from the spec that will be scored.
  const rules = page.getByTestId('custom-rules');
  await expect(rules).toBeVisible({ timeout: 15_000 });
  await expect(rules).toContainText('Sam & Jack vs James & Tim');
  await expect(rules).toContainText('the difference between the Daytona numbers counts');
  await expect(page.getByText('$0.25 a point, a man')).toBeVisible();

  await page.getByRole('button', { name: 'Tee off' }).click();
  await expect(page).toHaveURL(/\/round\/[0-9a-f-]{36}$/);
  const round = backend.writes.find(w => w.table === 'rounds')?.body as { games: { type: string; stakes: number; spec: { sides: { teams: string[][] } } }[] };
  const players = backend.writes.find(w => w.table === 'players')?.body as { id: string }[];
  expect(round.games[0].type).toBe('custom');
  expect(round.games[0].stakes).toBe(0.25);
  // Teams reference the inserted players, not names or setup-screen keys.
  const ids = players.map(p => p.id);
  expect(round.games[0].spec.sides.teams).toEqual([[ids[0], ids[1]], [ids[2], ids[3]]]);
});

test('custom game on the scorecard: rules, points and live money', async ({ page }) => {
  await mockBackend(page, {
    games: [{ id: 'g9', type: 'custom', stakes: 1, useNet: true, spec: PRESETS.highLow([['p1', 'p2'], ['p3', 'p4']]) }],
  });
  await page.goto(`/round/${R_LIVE}`);
  const card = page.getByTestId('custom-game');
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(card).toContainText('High-low');
  await expect(card).toContainText('Thru 12');
  await card.getByRole('button', { name: /Sam & Jack vs James & Tim/ }).click();
  await expect(card).toContainText('1 point for the better high ball');
});

test('wolf: the scorekeeper records the pick on the scorecard', async ({ page }) => {
  // The live round is scored through 12 with no picks: those holes need one, and the
  // scorecard opens on 13 (rotation: Sam is the wolf).
  await mockBackend(page, { games: [{ id: 'gw', type: 'wolf', stakes: 2, carryover: false, useNet: true, wolfPicks: [] }] });
  await page.goto(`/round/${R_LIVE}`);
  const bar = page.getByTestId('wolf-pick-bar');
  await expect(bar).toBeVisible({ timeout: 15_000 });
  await expect(bar.getByTestId('wolf-name')).toContainText('is the wolf');
  await expect(bar.getByRole('button', { name: 'Hole 1 needs a pick' })).toBeVisible();
  await bar.getByRole('button', { name: /^Lone wolf/ }).click();
  await expect(bar.getByTestId('wolf-pick')).toContainText('lone wolf');
});

const NASSAU = { id: 'gn', type: 'nassau', stakes: 5, useNet: true, rules: 2 };

test('nassau with four: a bet for each pair, live and on the results', async ({ page }, info) => {
  await mockBackend(page, { games: [NASSAU] });
  await page.goto(`/round/${R_LIVE}`);
  const card = page.getByTestId('pair-bets');
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.scrollIntoViewIfNeeded();
  await info.attach('pairs-live', { body: await page.screenshot(), contentType: 'image/png' });
  await page.goto(`/round/${R_DONE}/complete`);
  await expect(page.getByText('Sam v Jack')).toBeAttached({ timeout: 15_000 });
  await info.attach('pairs-results', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
});

test('strokes and scoring: a choice on the review is saved with the round', async ({ page }, info) => {
  const backend = await mockBackend(page);
  await page.goto('/play');
  await page.getByLabel('Describe your round').fill(SENTENCE);
  await page.getByRole('button', { name: 'Set it up' }).click();
  const card = page.getByTestId('rule-options');
  await card.getByRole('button', { name: /Strokes and scoring/ }).click({ timeout: 15_000 });
  await card.getByRole('button', { name: '90%' }).click();
  await card.getByRole('button', { name: 'Per hole up' }).click();
  await expect(page.getByText('$2 a hole up, a man')).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  await info.attach('rules', { body: await page.screenshot(), contentType: 'image/png' });
  await page.getByRole('button', { name: 'Tee off' }).click();
  await expect(page).toHaveURL(/\/round\/[0-9a-f-]{36}$/);
  const round = backend.writes.find(w => w.table === 'rounds')?.body as { games: unknown[] };
  expect(round.games).toMatchObject([
    { type: 'match', handicapPct: 90, rules: 2 }, { type: 'sixes', handicapPct: 90, sixesPayout: 'per_hole', rules: 2 },
  ]);
});

test('a missing handicap is asked for before tee-off', async ({ page }, info) => {
  const backend = await mockBackend(page, { ai: false });
  await page.goto('/play');
  await page.getByLabel('Describe your round').fill('Sonoma with Jack and Pete, skins $2');
  await page.getByRole('button', { name: 'Set it up' }).click();
  await expect(page.getByText('Pete has no handicap')).toBeVisible({ timeout: 15_000 });
  await info.attach('ask', { body: await page.screenshot(), contentType: 'image/png' });
  await page.getByRole('button', { name: "Add Pete's" }).click();
  await page.getByLabel('Handicap index').fill('15.2');
  await info.attach('sheet', { body: await page.screenshot(), contentType: 'image/png' });
  await page.getByRole('button', { name: 'Use it' }).click();
  await expect(page.getByText('Pete has no handicap')).toBeHidden();
  await page.getByRole('button', { name: 'Tee off' }).click();
  await expect(page).toHaveURL(/\/round\/[0-9a-f-]{36}$/);
  const players = backend.writes.find(w => w.table === 'players')?.body as { name: string; handicap: number | null }[];
  expect(players.find(p => p.name === 'Pete')?.handicap).toBe(15.2);
});

test('no AI: the offline parser still sets the round up, and says so', async ({ page }) => {
  await mockBackend(page, { ai: false });
  await page.goto('/play');
  await page.getByLabel('Describe your round').fill('Sonoma with Jack and Tim, $20 match');
  await page.getByRole('button', { name: 'Set it up' }).click();
  await expect(page.getByText(/Set up offline from your words/)).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText('Jack Turner')).toBeVisible();
});

test('free account: Pro games offer the upgrade or start without them', async ({ page }) => {
  await mockBackend(page, { tier: 'free' });
  await page.goto('/play');
  await page.getByLabel('Describe your round').fill(SENTENCE);
  await page.getByRole('button', { name: 'Set it up' }).click();
  await expect(page.getByRole('button', { name: /Unlock Sixes/ })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: /Start without Sixes/ }).click();
  await expect(page.getByRole('button', { name: 'Tee off' })).toBeEnabled();
});

test('a manual setup is one tap away', async ({ page }) => {
  await mockBackend(page);
  await page.goto('/play');
  await page.getByRole('button', { name: 'Set up by hand' }).click();
  await expect(page).toHaveURL(/\/new-round$/);
});

test('home: the centre tab opens say-it-and-play', async ({ page }) => {
  await mockBackend(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'New round' }).click();
  await expect(page).toHaveURL(/\/play$/);
  await expect(page.getByLabel('Describe your round')).toBeVisible();
});

// The toast container went missing for months and no message ever showed. Any toast
// counts here: copying the invite succeeds or fails depending on the browser's clipboard.
test('toasts show: inviting your group reports what happened', async ({ page }) => {
  await mockBackend(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Invite friends to MATCH' }).click();
  await expect(page.locator('[data-sonner-toast]').first()).toBeVisible({ timeout: 5_000 });
});

test('scorecard: entering a score saves it', async ({ page }) => {
  const backend = await mockBackend(page);
  await page.goto(`/round/${R_LIVE}`);
  await expect(page.getByText('Hole 13').first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Increase score' }).first().click();
  await expect.poll(() => backend.writes.some(w => w.table === 'scores'), { timeout: 10_000 }).toBe(true);
});

// A failed save used to live only in memory and was lost if the app closed.
test('no signal: a score is kept on the phone and synced when back', async ({ page, context }) => {
  const backend = await mockBackend(page);
  await page.goto(`/round/${R_LIVE}`);
  await expect(page.getByText('Hole 13').first()).toBeVisible({ timeout: 15_000 });
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Increase score' }).first().click();
  await expect(page.getByText(/Scores are saved on this phone/)).toBeVisible({ timeout: 10_000 });
  expect(backend.writes.some(w => w.table === 'scores')).toBe(false);
  const queued = await page.evaluate(() => new Promise<number>((resolve) => {
    const req = indexedDB.open('match-golf-offline');
    req.onsuccess = () => {
      const tx = req.result.transaction('pendingScores', 'readonly');
      const all = tx.objectStore('pendingScores').getAll();
      all.onsuccess = () => resolve(all.result.length);
      all.onerror = () => resolve(-1);
    };
    req.onerror = () => resolve(-1);
  }));
  expect(queued).toBeGreaterThan(0);
  await context.setOffline(false);
  await expect.poll(() => backend.writes.some(w => w.table === 'scores'), { timeout: 15_000 }).toBe(true);
});

// App Store review: "Can't get past the login splash screen". With the backend paused,
// sign-in failed silently (no toasts were mounted) and the app looked stuck.
test('login: server down shows why, instead of sitting there', async ({ page }) => {
  await mockBackend(page, { signedIn: false, auth: 'down' });
  await page.goto('/auth');
  await page.getByRole('button', { name: /sign in/i }).first().click();
  await page.getByLabel(/email/i).fill('sam@example.com');
  await page.getByLabel(/password/i).first().fill('Password123');
  await page.locator('form').getByRole('button', { name: /^sign in/i }).click();
  await expect(page.getByTestId('auth-form-error')).toHaveText(/Can't reach MATCH right now/, { timeout: 20_000 });
  await expect(page.locator('form').getByRole('button', { name: /^sign in/i })).toBeEnabled();
});

// An expired session needs the server to refresh. If it never answers, the app used to
// stay on its loading screen; now it carries on with the session saved on the phone.
test('launch: a hung session refresh still gets you in', async ({ page }) => {
  await mockBackend(page, { auth: 'hang' });
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'New round' })).toBeVisible({ timeout: 15_000 });
});

test('launch: the splash always clears', async ({ page }) => {
  await mockBackend(page);
  await page.goto('/');
  await expect(page.locator('[data-splash]')).toHaveCount(0, { timeout: 6_000 });
});

test('settle up: the team match is paid out', async ({ page }) => {
  await mockBackend(page);
  await page.goto(`/round/${R_DONE}/complete`);
  // $20 a man on the match plus net Sixes: Sam is up $22, the same as the live tracker
  // shows on 18. (It said $28 while settle-up scored the net Sixes game gross.)
  await expect(page.getByText('+$22').first()).toBeVisible({ timeout: 15_000 });
});

test('report a watch-party message and block its author', async ({ page }) => {
  const at = '2026-11-23T16:00:00Z';
  const backend = await mockBackend(page, {
    watchMessages: [
      { id: 'wm-1', author_id: 'u-jack', author_name: 'Jack Turner', author_avatar: null, body: 'You owe me twenty, loser', is_post_reveal: false, is_player: true, created_at: at },
      { id: 'wm-2', author_id: 'u-james', author_name: 'James Reid', author_avatar: null, body: 'Great match', is_post_reveal: false, is_player: true, created_at: at },
      { id: 'wm-3', author_id: UID, author_name: 'Sam Carter', author_avatar: null, body: 'Thanks all', is_post_reveal: false, is_player: true, created_at: at },
    ],
  });
  const firstRow = (b: unknown) => (Array.isArray(b) ? b[0] : b) as Record<string, unknown>;

  await page.goto(`/watch/${R_DONE}`);
  await expect(page.getByText('You owe me twenty, loser')).toBeVisible({ timeout: 15_000 });
  // Your own message has no Report/Block.
  await expect(page.getByRole('button', { name: /More options for Sam/ })).toHaveCount(0);

  // Report it.
  await page.getByRole('button', { name: "More options for Jack's message" }).click();
  await page.getByRole('button', { name: 'Report message' }).click();
  await page.getByRole('radio', { name: 'Harassment or bullying' }).click();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(page.getByText("Thanks. We'll review it within 24 hours.")).toBeVisible();
  const report = backend.writes.find(w => w.table === 'content_reports');
  expect(firstRow(report?.body)).toMatchObject({
    reporter_id: UID, target_type: 'watch_party_message', target_id: 'wm-1', target_user_id: 'u-jack', reason: 'harassment',
  });

  // Block the author: confirm, then their messages are gone and the friendship is removed.
  await page.getByRole('button', { name: "More options for Jack's message" }).click();
  await page.getByRole('button', { name: 'Block Jack' }).click();
  await expect(page.getByText('Block Jack?')).toBeVisible();
  await expect(page.getByText(/they can't send you friend requests or notifications/)).toBeVisible();
  await page.getByRole('button', { name: 'Block', exact: true }).click();
  await expect(page.getByText('You owe me twenty, loser')).toHaveCount(0);
  await expect(page.getByText('Great match')).toBeVisible();
  expect(firstRow(backend.writes.find(w => w.table === 'user_blocks')?.body)).toMatchObject({ blocker_id: UID, blocked_id: 'u-jack' });
  expect(backend.writes.some(w => w.table === 'friendships' && w.method === 'DELETE')).toBe(true);
});

const SONOMA = { query: 'Sonoma Golf Club', tee: 'II', holes: null, nine: null };
const noGame = { carryover: null, autoPress: null, modified: null, teams: null, teamScoring: null, perHole: null, custom: null };

test('a game that needs four players: one tap swaps it for one that fits', async ({ page }) => {
  const backend = await mockBackend(page, {
    plan: {
      course: SONOMA, players: [{ name: 'Jack', handicap: null }, { name: 'Jim', handicap: null }],
      userPlaying: true, userHandicap: null,
      games: [{ type: 'vegas', stake: 1, ...noGame }], handicaps: null, unsupported: [],
    },
  });
  await page.goto('/play');
  await page.getByLabel('Describe your round').fill('Vegas with Jack and Jim at Sonoma, a buck a point');
  await page.getByRole('button', { name: 'Set it up' }).click();

  const issues = page.getByTestId('draft-issues');
  await expect(issues).toContainText('Vegas needs exactly 4 players; you have 3', { timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Sort out the red items to start' })).toBeDisabled();
  await page.getByRole('button', { name: /Play Nines instead · \$1 a point/ }).click();

  await expect(issues).toHaveCount(0);
  await expect(page.getByText('Playing Nines instead of Vegas (3 players)')).toBeVisible();
  await page.getByRole('button', { name: 'Tee off' }).click();
  await expect(page).toHaveURL(/\/round\/[0-9a-f-]{36}$/);
  const round = backend.writes.find(w => w.table === 'rounds')?.body as { games: { type: string; stakes: number }[] };
  expect(round.games.map(g => [g.type, g.stakes])).toEqual([['nines', 1]]);
});

test('not a round: asks again with examples instead of a screen of red', async ({ page }) => {
  await mockBackend(page, {
    plan: {
      course: { query: null, tee: null, holes: null, nine: null }, players: [], userPlaying: true, userHandicap: null,
      games: [], handicaps: null, unsupported: [{ said: 'bowling', why: 'not_golf' }],
    },
  });
  await page.goto('/play');
  await page.getByLabel('Describe your round').fill('bowling with the guys tonight');
  await page.getByRole('button', { name: 'Set it up' }).click();

  const screen = page.getByTestId('not-a-round');
  await expect(screen).toBeVisible({ timeout: 15_000 });
  await expect(screen).toContainText('What’s the round?');
  await expect(page.getByTestId('not-set-up')).toContainText('MATCH sets up golf rounds on a course');
  await expect(page.getByRole('button', { name: 'Tee off' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Say it again' }).click();
  await expect(page.getByLabel('Describe your round')).toBeVisible();
});

test('playing for a beer, a side bet and a game MATCH does not know: explained, never blocking', async ({ page }) => {
  const backend = await mockBackend(page, {
    plan: {
      course: SONOMA, players: [{ name: 'Jack', handicap: null }, { name: 'Jim', handicap: null }],
      userPlaying: true, userHandicap: null,
      games: [{ type: 'skins', stake: null, ...noGame }], handicaps: null,
      unsupported: [
        { said: 'for a beer', why: 'not_money' },
        { said: 'greenies', why: 'side_bet' },
        { said: 'Zombie Golf', why: 'unknown_game' },
        { said: 'mulligans on the first', why: 'house_rule' },
      ],
    },
  });
  await page.goto('/play');
  await page.getByLabel('Describe your round').fill('Sonoma with Jack and Jim, skins for a beer, greenies, Zombie Golf, mulligans on the first');
  await page.getByRole('button', { name: 'Set it up' }).click();

  const notes = page.getByTestId('not-set-up');
  await expect(notes).toBeVisible({ timeout: 15_000 });
  await expect(notes).toContainText('add it during the round from Side bets');
  await expect(notes).toContainText("Zombie Golf: MATCH doesn't know this game yet");
  await expect(notes.getByRole('button', { name: 'Game Builder' })).toBeVisible();
  await expect(page.getByText('Skins with no money')).toBeVisible();

  // The amount is one tap away: put $2 on the skins.
  await page.getByRole('button', { name: 'Change the Skins amount' }).click();
  await page.getByRole('group', { name: 'Amounts' }).getByRole('button', { name: '$2', exact: true }).click();
  await expect(page.getByText('$2 a skin')).toBeVisible();

  await page.getByRole('button', { name: 'Tee off' }).click();
  await expect(page).toHaveURL(/\/round\/[0-9a-f-]{36}$/);
  const round = backend.writes.find(w => w.table === 'rounds')?.body as { games: { type: string; stakes: number }[] };
  expect(round.games.map(g => [g.type, g.stakes])).toEqual([['skins', 2]]);
});

// Toasts used Sonner's 16px phone offset and slid under the Dynamic Island.
test('toasts sit below the Dynamic Island', async ({ page }) => {
  await mockBackend(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Invite friends to MATCH' }).click();
  const toast = page.locator('[data-sonner-toast]').first();
  await expect(toast).toBeVisible({ timeout: 5_000 });
  await page.waitForTimeout(600); // slide-in
  const box = await toast.boundingBox();
  expect(box!.y, 'toast top (the island ends at 59pt)').toBeGreaterThanOrEqual(59);
});

// The keyboard slides over the web view in the iOS app. Simulate it by shrinking the
// visual viewport: onboarding's Next button must sit above it, and Return must work.
test('onboarding: Next stays above the keyboard, and onboarding shows once', async ({ page }) => {
  const KEYBOARD = 336;
  await page.addInitScript(k => {
    const listeners: Record<string, (() => void)[]> = {};
    const vv = {
      get height() { return window.innerHeight - k; },
      offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, scale: 1,
      get width() { return window.innerWidth; },
      addEventListener: (t: string, f: () => void) => { (listeners[t] ||= []).push(f); },
      removeEventListener: () => {},
    };
    Object.defineProperty(window, 'visualViewport', { get: () => vv, configurable: true });
  }, KEYBOARD);
  const backend = await mockBackend(page, { onboarded: false });
  await page.goto('/');
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 15_000 });
  const next = page.getByTestId('onboarding-next');
  await expect(next).toBeVisible();
  const box = await next.boundingBox();
  const viewport = page.viewportSize()!;
  expect(box!.y + box!.height, 'Next button bottom vs keyboard top').toBeLessThanOrEqual(viewport.height - KEYBOARD);

  // Return on the name step moves on and records onboarding as done.
  await page.getByLabel('Your name').fill('Sam Carter');
  await page.getByLabel('Your name').press('Enter');
  await expect(page.getByText('Add a profile photo')).toBeVisible();
  await expect.poll(() => backend.writes.some(w => w.table === 'profiles' && (w.body as { has_onboarded?: boolean })?.has_onboarded === true)).toBe(true);

  // The (mock) profile still says not onboarded; this phone remembers, so it never comes back.
  await page.goto('/');
  await page.waitForTimeout(1500);
  await expect(page).not.toHaveURL(/\/onboarding/);
});

test('scorecard tour: shows once, closing it counts', async ({ page }) => {
  const backend = await mockBackend(page, { tutorialsSeen: false });
  await page.goto(`/round/${R_LIVE}`);
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  await expect(skip).toBeVisible({ timeout: 15_000 });
  await skip.click();
  await expect.poll(() => backend.writes.some(w => w.table === 'rpc/mark_tutorial_seen')).toBe(true);
  await page.reload();
  await expect(page.getByText('Hole 13').first()).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1500);
  await expect(page.getByRole('button', { name: 'Skip', exact: true })).toHaveCount(0);
});

// Invite loop: the host is offered to invite guests; a guest claims their seat by code.
test('invite: host sees the invite sheet for guests', async ({ page }) => {
  await mockBackend(page, { guestTim: true });
  await page.goto(`/round/${R_LIVE}`);
  await expect(page.getByTestId('invite-group-list')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('invite-group-list').getByText(/Tim/)).toBeVisible();
});

test('invite: join by code and claim a seat', async ({ page }) => {
  const backend = await mockBackend(page, { guestTim: true });
  await page.goto('/join');
  await page.getByRole('textbox').first().fill('FARE42');
  await page.getByRole('button', { name: 'Continue' }).click();
  const picker = page.getByTestId('seat-picker');
  await expect(picker).toBeVisible({ timeout: 10_000 });
  await picker.getByRole('button', { name: /Tim Shaw/ }).click();
  await expect.poll(() => backend.writes.some(w => w.table === 'rpc/claim_guest_seat')).toBe(true);
  await expect(page).toHaveURL(new RegExp(`/round/${R_LIVE}`));
});

test('tournament: start one with my group and see the combined leaderboard', async ({ page }) => {
  const backend = await mockBackend(page);
  await page.goto('/tournament/new');
  await page.getByPlaceholder(/Member-guest/).fill('Saturday Cup');
  await page.getByRole('radio').first().click();
  await page.getByRole('button', { name: 'Create tournament' }).click();
  await expect(page).toHaveURL(/\/tournament\/[0-9a-f-]+$/, { timeout: 10_000 });
  await expect.poll(() => backend.writes.some(w => w.table === 'rpc/set_round_tournament')).toBe(true);
  const board = page.getByRole('list', { name: 'Leaderboard' });
  await expect(board).toBeVisible({ timeout: 10_000 });
  await expect(board.getByText(/Thru \d+/).first()).toBeVisible();
  await expect(page.getByText('Saturday Cup')).toBeVisible();
});

// iOS drops idle connections (error -1005). One failed request used to show "Round not
// found" on a finished round, or the round without its scores and so the wrong money.
for (const table of ['rounds', 'scores', 'presses']) {
  test(`finished round: a dropped ${table} request is retried`, async ({ page }) => {
    await mockBackend(page);
    let dropped = 0;
    await page.route(new RegExp(`/rest/v1/${table}\\?.*${R_DONE}`), r => (dropped++ === 0 ? r.abort('connectionreset') : r.fallback()));
    await page.goto(`/round/${R_DONE}/complete`);
    await expect(page.getByText('+$22').first()).toBeVisible({ timeout: 15_000 });
    expect(dropped).toBeGreaterThan(1);
  });
}

test('finished round: no signal says so and offers Try again', async ({ page }) => {
  await mockBackend(page);
  let down = true;
  await page.route(new RegExp(`/rest/v1/scores\\?.*${R_DONE}`), r => (down ? r.abort('connectionreset') : r.fallback()));
  for (const path of ['complete', 'dashboard']) {
    down = true;
    await page.goto(`/round/${R_DONE}/${path}`);
    await expect(page.getByText("Couldn't load this round")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Round not found')).toHaveCount(0);
    down = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('Sonoma GC (II)').first()).toBeVisible({ timeout: 15_000 });
  }
});
