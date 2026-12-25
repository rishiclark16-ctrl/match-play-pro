/**
 * Every screen, at every device size: loads cleanly, no console errors, nothing
 * off-screen, tap targets big enough, no new accessibility violations. A full-page
 * screenshot of each is attached to the report for human (and Claude) review.
 */
import { test, expect, type Page } from '@playwright/test';
import { mockBackend, R_DONE, R_LIVE, SENTENCE, T_ID } from './mockBackend';
import { audit, ratchet, watchConsole } from './audit';

interface Screen { name: string; path: string; signedIn?: boolean; onboarded?: boolean; plan?: unknown; tournament?: boolean | 'full'; ready?: (page: Page) => Promise<void> }

const sayIt = (text: string, until: (page: Page) => Promise<void>) => async (page: Page) => {
  await page.getByLabel('Describe your round').fill(text);
  await page.getByRole('button', { name: 'Set it up' }).click();
  await until(page);
};
const noGame = { carryover: null, autoPress: null, modified: null, teams: null, teamScoring: null, perHole: null, custom: null };

const SCREENS: Screen[] = [
  { name: 'home', path: '/' },
  { name: 'home-tournament', path: '/', tournament: true,
    ready: async page => { await expect(page.getByRole('button', { name: /Open Saturday Cup leaderboard/ })).toBeVisible({ timeout: 10_000 }); } },
  { name: 'tournament', path: `/tournament/${T_ID}`, tournament: true,
    ready: async page => { await expect(page.getByRole('list', { name: 'Leaderboard' })).toBeVisible({ timeout: 10_000 }); } },
  { name: 'tournament-teams', path: `/tournament/${T_ID}`, tournament: 'full',
    ready: async page => { await page.getByRole('tab', { name: 'Teams' }).click(); await expect(page.getByRole('list', { name: 'Teams' })).toBeVisible({ timeout: 10_000 }); } },
  { name: 'tournament-ryder', path: `/tournament/${T_ID}`, tournament: 'full',
    ready: async page => { await page.getByRole('tab', { name: 'Ryder Cup' }).click(); await expect(page.getByRole('list', { name: 'Matches' })).toBeVisible({ timeout: 10_000 }); } },
  { name: 'tournament-side-games', path: `/tournament/${T_ID}`, tournament: 'full',
    ready: async page => { await page.getByRole('tab', { name: 'Side games' }).click(); await expect(page.getByRole('region', { name: 'Skins' })).toBeVisible({ timeout: 10_000 }); } },
  { name: 'tournament-feed', path: `/tournament/${T_ID}`, tournament: 'full',
    ready: async page => { await page.getByRole('tab', { name: 'Feed' }).click(); await expect(page.getByText('Brutal field')).toBeVisible({ timeout: 10_000 }); } },
  { name: 'tournament-tv', path: `/tournament/${T_ID}/tv`, tournament: 'full',
    ready: async page => { await expect(page.getByRole('list', { name: 'Leaderboard' })).toBeVisible({ timeout: 10_000 }); } },
  { name: 'tournament-new-say', path: '/tournament/new',
    ready: async page => {
      await page.getByLabel('Describe the tournament').fill('Saturday Cup, 16 guys, net best ball, $20 in, two flights, skins and closest on the par 3s');
      await page.getByRole('button', { name: 'Set it up' }).click();
      await expect(page.getByText('Set up below')).toBeVisible({ timeout: 10_000 });
    } },
  { name: 'tournament-player-card', path: `/tournament/${T_ID}`, tournament: true,
    ready: async page => {
      await page.getByRole('button', { name: /^Eli Park/ }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
    } },
  { name: 'scorecard-tournament', path: `/round/${R_LIVE}`, tournament: true,
    ready: async page => { await expect(page.getByRole('button', { name: /Saturday Cup leaderboard/ })).toBeVisible({ timeout: 10_000 }); } },
  { name: 'play-compose', path: '/play' },
  {
    name: 'play-review', path: '/play',
    ready: async page => {
      await page.getByLabel('Describe your round').fill(SENTENCE);
      await page.getByRole('button', { name: 'Set it up' }).click();
      await expect(page.getByRole('button', { name: 'Tee off' })).toBeVisible({ timeout: 15_000 });
    },
  },
  {
    // Fix buttons on what blocks the round, and a "Not set up" card for what was said but can't be played.
    name: 'play-review-fixes', path: '/play',
    plan: {
      course: { query: 'Sonoma Golf Club', tee: 'II', holes: null, nine: null },
      players: [{ name: 'Jack', handicap: null }, { name: 'Jim', handicap: null }], userPlaying: true, userHandicap: null,
      games: [{ type: 'vegas', stake: 1, ...noGame }, { type: 'skins', stake: null, ...noGame }], handicaps: null,
      unsupported: [{ said: 'greenies', why: 'side_bet' }, { said: 'Zombie Golf', why: 'unknown_game' }, { said: 'for a beer', why: 'not_money' }],
    },
    ready: sayIt('Vegas and skins for a beer with Jack and Jim at Sonoma, greenies, Zombie Golf',
      async page => { await expect(page.getByTestId('not-set-up')).toBeVisible({ timeout: 15_000 }); }),
  },
  {
    name: 'play-not-a-round', path: '/play',
    plan: {
      course: { query: null, tee: null, holes: null, nine: null }, players: [], userPlaying: true, userHandicap: null,
      games: [], handicaps: null, unsupported: [{ said: 'bowling', why: 'not_golf' }],
    },
    ready: sayIt('bowling with the guys tonight', async page => { await expect(page.getByTestId('not-a-round')).toBeVisible({ timeout: 15_000 }); }),
  },
  { name: 'scorecard', path: `/round/${R_LIVE}` },
  { name: 'leaderboard', path: `/round/${R_LIVE}/leaderboard` },
  { name: 'dashboard', path: `/round/${R_LIVE}/dashboard` },
  { name: 'round-complete', path: `/round/${R_DONE}/complete` },
  { name: 'new-round', path: '/new-round' },
  { name: 'rounds', path: '/rounds' },
  { name: 'stats', path: '/stats' },
  { name: 'social', path: '/social' },
  { name: 'groups', path: '/groups' },
  { name: 'profile', path: '/profile' },
  { name: 'my-formats', path: '/my-formats' },
  { name: 'ai-game-builder', path: '/my-formats/new' },
  { name: 'auth', path: '/auth', signedIn: false },
  { name: 'join', path: '/join' },
  { name: 'watch', path: `/watch/${R_LIVE}` },
  { name: 'friend-profile', path: '/profile/u-jack' },
  { name: 'onboarding', path: '/onboarding', onboarded: false },
  { name: 'privacy-policy', path: '/privacy-policy', signedIn: false },
  { name: 'terms', path: '/terms-of-service', signedIn: false },
  { name: 'support', path: '/support', signedIn: false },
  { name: 'not-found', path: '/no-such-page' },
  {
    name: 'paywall', path: '/profile',
    ready: async page => {
      await page.getByRole('button', { name: /upgrade|go pro|unlock/i }).first().click();
      await expect(page.getByRole('dialog')).toBeVisible();
    },
  },
];

for (const screen of SCREENS) {
  test(`${screen.name}`, async ({ page }, testInfo) => {
    const consoleFindings = watchConsole(page);
    await mockBackend(page, { signedIn: screen.signedIn, plan: screen.plan, onboarded: screen.onboarded, tournament: screen.tournament, tier: screen.name === 'paywall' ? 'free' : 'pro' });
    await page.goto(screen.path);
    await page.waitForLoadState('networkidle');
    // The launch splash fades over the first screen; audit what's under it, not the fade.
    await page.locator('[data-splash]').waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {});
    if (screen.ready) await screen.ready(page);
    await page.waitForTimeout(1200); // let entrance animations settle
    // Toasts (e.g. "Shared with 3 friends" on results) fade in; axe measures contrast
    // mid-fade. Wait for running animations and transitions to finish.
    await page.waitForFunction(
      () => document.getAnimations().every(a => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity),
      undefined, { timeout: 5_000 },
    ).catch(() => {});

    // Never the error boundary, never a blank page.
    await expect(page.getByText(/something went wrong/i)).toHaveCount(0);
    expect((await page.locator('body').innerText()).trim().length, 'page rendered no text').toBeGreaterThan(20);

    await testInfo.attach(`${screen.name}.png`, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });

    const findings = await audit(page, consoleFindings);
    // QA_DUMP=1 prints every finding with its detail (colours, sizes) to help fix known debt.
    if (process.env.QA_DUMP) console.log(findings.map(f => `[${testInfo.project.name}/${screen.name}] ${f.key}  (${f.detail})`).join('\n'));
    const { added, fixed } = ratchet(findings, screen.name, testInfo);
    if (fixed.length) testInfo.annotations.push({ type: 'fixed', description: `${fixed.length} known issue(s) gone. Run UPDATE_QA_BASELINE=1 to record: ${fixed.join(' | ')}` });
    expect(added.map(f => `${f.key}  (${f.detail})`), `New UI issues on ${screen.name}`).toEqual([]);
  });
}
