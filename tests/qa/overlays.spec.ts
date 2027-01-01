/**
 * Popups: fully on screen with a real iPhone's safe areas, every control reachable,
 * closable, and gone once closed. Tours show once, even if the app is quit mid-tour.
 */
import { test, expect, type Page } from '@playwright/test';
import { mockBackend, R_DONE, R_LIVE, type BackendOptions } from './mockBackend';
import { FORMAT_ID, GROUP_ID, UID } from './fixtures';
import { fakeKeyboard, iphoneInsets, overlayProblems } from './overlays';

async function open(page: Page, path: string, opts: BackendOptions = {}) {
  await mockBackend(page, opts);
  await iphoneInsets(page);
  await page.goto(path);
  await page.locator('[data-splash]').waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {});
}
const settled = (page: Page) => page.waitForTimeout(800);

test.skip(({ viewport }) => (viewport?.width ?? 0) > 500, 'phones');

test('app tour: Next is reachable above the bottom nav, and quitting mid-tour ends it', async ({ page }) => {
  await open(page, '/profile', { tutorialsSeen: false });
  // What onboarding does when it finishes.
  await page.evaluate(() => { history.replaceState({ usr: { showTutorial: true, fromOnboarding: true }, key: 'k', idx: 0 }, '', '/'); });
  await page.reload();
  const next = page.getByRole('button', { name: 'Next', exact: true });
  await expect(next).toBeVisible({ timeout: 15_000 });
  await settled(page);
  expect(await overlayProblems(page)).toEqual([]);
  await next.click();
  await page.reload(); // quit with the tour open
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await page.waitForTimeout(2500);
  await expect(page.getByRole('button', { name: 'Close tour' })).toHaveCount(0);
});

test('scorecard tour: closes, and does not come back after a quit', async ({ page }) => {
  await open(page, `/round/${R_LIVE}`, { tutorialsSeen: false });
  const skip = page.getByRole('button', { name: 'Skip tutorial' });
  await expect(skip).toBeVisible({ timeout: 15_000 });
  await settled(page);
  const next = page.getByRole('button', { name: 'Next', exact: true });
  for (;;) { // every step: the cards differ in height
    expect(await overlayProblems(page)).toEqual([]);
    if (!(await next.count())) break;
    await next.click();
    await settled(page);
  }
  await skip.click();
  await expect(skip).toHaveCount(0);
  await page.reload();
  await page.waitForTimeout(4000);
  await expect(skip).toHaveCount(0);
});

test('enter round code: centred and closable', async ({ page }) => {
  await open(page, '/');
  await page.getByRole('button', { name: /watch/i }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await settled(page);
  expect(await overlayProblems(page)).toEqual([]);
  const box = (await dialog.boundingBox())!;
  const vh = page.viewportSize()!.height;
  expect(Math.abs(box.y + box.height / 2 - vh / 2)).toBeLessThan(4);
  await page.mouse.click(10, vh - 20); // outside, over the bottom nav
  await expect(dialog).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe('/');
});

test.describe('with the keyboard open', () => {
  const cases: [string, string, BackendOptions, (page: Page) => Promise<void>][] = [
    ['enter round code', '/', {}, async page => { await page.getByRole('button', { name: /watch/i }).first().click(); }],
    ['sign up', '/auth', { signedIn: false }, async page => { await page.getByRole('button', { name: /sign up with email|create account/i }).first().click(); }],
    ['delete account', '/profile', {}, async page => { await page.getByRole('button', { name: /delete account/i }).click(); }],
  ];
  for (const [name, path, opts, show] of cases) {
    test(`${name}: every field and button stays above it`, async ({ page }) => {
      const keyboard = await fakeKeyboard(page);
      await open(page, path, opts);
      await show(page);
      const popup = page.locator('[role="dialog"], [role="alertdialog"]').last();
      await expect(popup).toBeVisible();
      await settled(page);
      await popup.locator('input').first().focus();
      await keyboard.open();
      expect(await overlayProblems(page)).toEqual([]);
    });
  }
});

test('share this round: fits, and closes', async ({ page }) => {
  await open(page, `/round/${R_LIVE}`);
  await page.getByRole('button', { name: /more|menu|options/i }).first().click();
  await settled(page);
  expect(await overlayProblems(page)).toEqual([]);
  await page.getByRole('menuitem', { name: /share/i }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Share this round' });
  await expect(dialog).toBeVisible();
  await settled(page);
  expect(await overlayProblems(page)).toEqual([]);
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toHaveCount(0);
});

test('invite sheet: fits', async ({ page }) => {
  await open(page, `/round/${R_LIVE}`, { guestTim: true });
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
  await settled(page);
  expect(await overlayProblems(page)).toEqual([]);
});

test('results: "Shared with friends" shows once, not on every visit', async ({ page }) => {
  await open(page, `/round/${R_DONE}/complete`);
  const toast = page.getByText(/^Shared with/);
  await expect(toast).toBeVisible({ timeout: 10_000 });
  await page.reload();
  await page.waitForTimeout(4000);
  await expect(toast).toHaveCount(0);
});

test('onboarding: a failing save cannot lock anyone out', async ({ page }) => {
  await open(page, '/onboarding', { onboarded: false });
  await page.route(/rest\/v1\/profiles/, r => r.request().method() === 'PATCH' ? r.fulfill({ status: 500, json: { message: 'down' } }) : r.fallback());
  await page.locator('input').first().fill('Sam Carter');
  const go = page.getByRole('button', { name: /^(Next|Start playing|Finish|Skip)/i });
  await expect(go.first()).toBeVisible({ timeout: 15_000 });
  for (let i = 0; i < 10 && new URL(page.url()).pathname === '/onboarding'; i++) {
    await go.last().click(); // Next; the first match is Skip, up under the error message
    await page.waitForTimeout(700);
  }
  await expect(page).toHaveURL(/\/$/);
});

test('tournament setup scrolls to the end', async ({ page }) => {
  await open(page, '/tournament/new');
  await expect(page.getByRole('button', { name: 'Create tournament' })).toBeVisible({ timeout: 15_000 });
  const reach = await page.locator('main').evaluate(el => {
    el.scrollTop = el.scrollHeight;
    const last = el.lastElementChild!.getBoundingClientRect().bottom;
    return { last, footer: document.querySelector('footer')!.getBoundingClientRect().top };
  });
  expect(reach.last).toBeLessThanOrEqual(reach.footer);
});

test('friend invite link over the free limit: the paywall closes and stays closed', async ({ page }) => {
  await open(page, '/social?add=ZZZ9', { tier: 'free' });
  const paywall = page.getByRole('dialog');
  await expect(paywall).toBeVisible({ timeout: 10_000 });
  await settled(page);
  await paywall.getByRole('button', { name: /close/i }).first().click();
  await page.waitForTimeout(2000);
  await expect(paywall).toHaveCount(0);
});

const BINGO = [{ id: 'h', type: 'house', stakes: 5, activePrimitives: [{ id: 'format_bingo_bango_bongo', value: null }, { id: 'settlement_unit_value', value: 5 }] }];

test('bingo bango bongo asks once, for the hole just scored', async ({ page }) => {
  await open(page, `/round/${R_LIVE}`, { games: BINGO });
  await expect(page.getByText('Hole 13').first()).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(2000);
  const save = page.getByRole('button', { name: 'Save Results' });
  await expect(save).toHaveCount(0); // used to open for hole 1 on every visit
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Increase score' }).nth(i).click();
  await expect(save).toBeVisible({ timeout: 5_000 });
  await settled(page);
  expect(await overlayProblems(page)).toEqual([]);
  await page.getByRole('button', { name: 'Close', exact: true }).last().click();
  await expect(save).toHaveCount(0);
  await page.waitForTimeout(1200);
  await expect(save).toHaveCount(0);
  await page.getByRole('button', { name: /Add hole 13's bingo/ }).click();
  await expect(save).toBeVisible();
});

test('round complete: "Keep scoring" is remembered', async ({ page }) => {
  await open(page, `/round/${R_LIVE}`);
  const state = await mockBackend(page);
  for (const p of state.tables.players.filter(p => p.round_id === R_LIVE)) {
    for (let h = 13; h <= 18; h++) state.tables.scores.push({ id: `t${p.id}-${h}`, player_id: p.id, round_id: R_LIVE, hole_number: h, strokes: 4 });
  }
  await page.reload();
  const title = page.getByRole('heading', { name: 'Round complete' });
  await expect(title).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Keep scoring' }).click();
  await expect(title).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel('Exit round')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(3000);
  await expect(title).toHaveCount(0);
});

test('game settings: Save is on screen, and closing the menu presses nothing else', async ({ page }) => {
  await open(page, `/round/${R_LIVE}`);
  const menu = page.locator('header').getByRole('button', { name: 'More options' });
  await expect(menu).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1000);
  await menu.click();
  await expect(page.getByRole('menu')).toBeVisible();
  await page.mouse.click(90, (page.viewportSize()!.height * 2) / 3);
  await expect(page.getByRole('menu')).toHaveCount(0);
  await settled(page);
  await expect(page.getByLabel('Close score input')).toHaveCount(0);
  await menu.click();
  await page.getByRole('menuitem', { name: /game settings/i }).click();
  await settled(page);
  await page.getByRole('dialog').getByRole('switch').first().click();
  await settled(page);
  await expect(page.getByRole('button', { name: /Changes/ })).toBeInViewport({ ratio: 1 });
});

test('group tab: settling from the sheet of a player who owes has them paying', async ({ page }) => {
  await open(page, '/profile', { groups: true });
  const entry = (id: string, amount: number) => ({ id: `l-${id}`, group_id: GROUP_ID, round_id: R_DONE, profile_id: id, amount, game_breakdown: { skins: amount }, created_at: '2026-11-20T12:00:00Z', rounds: null });
  await page.route(/\/rest\/v1\/group_ledger_entries/, r => r.fulfill({ json: [entry(UID, 40), entry('u-jack', -40)] }));
  let saved: Record<string, unknown> | undefined;
  await page.route(/\/rest\/v1\/group_settlements/, r => {
    if (r.request().method() !== 'POST') return r.fulfill({ json: [] });
    saved = [r.request().postDataJSON()].flat()[0];
    return r.fulfill({ status: 201, json: [] });
  });
  await page.goto('/groups');
  await page.getByText('Saturday Skins').first().click();
  await page.getByRole('button', { name: /Jack owes \$40/ }).getByText('Jack', { exact: true }).click({ timeout: 15_000 });
  await page.getByRole('button', { name: /Settle up ·/ }).click();
  await settled(page);
  await expect(page.getByRole('dialog').last()).toContainText(/Jack\s*owes\s*(SC)?\s*Sam/);
  await expect(page.getByRole('dialog').last()).toContainText('$40');
  await page.getByRole('button', { name: /paid in cash/i }).click();
  await expect.poll(() => saved).toMatchObject({ from_profile_id: 'u-jack', to_profile_id: UID, amount: 40 });
});

test.describe('deleting asks first', () => {
  const cases: [string, string, BackendOptions, RegExp, string][] = [
    ['a round', '/', {}, /^Delete round$/, 'Delete round'],
    ['a group', '/groups', { groups: true }, /^Delete Saturday Skins$/, 'Delete group'],
    ['a saved format', `/my-formats/${FORMAT_ID}/edit`, { formats: true }, /^Delete format$/, 'Delete format'],
  ];
  for (const [name, path, opts, button, confirm] of cases) {
    test(name, async ({ page }) => {
      const deletes: string[] = [];
      page.on('request', r => { if (r.method() === 'DELETE') deletes.push(r.url()); });
      await open(page, path, opts);
      await page.getByRole('button', { name: button }).first().click({ timeout: 15_000 });
      const dialog = page.getByRole('alertdialog');
      await expect(dialog).toBeVisible();
      await settled(page);
      expect(await overlayProblems(page)).toEqual([]);
      await dialog.getByRole('button', { name: 'Keep it' }).click();
      await expect(dialog).toHaveCount(0);
      await page.waitForTimeout(500);
      expect(deletes).toEqual([]);
      await page.getByRole('button', { name: button }).first().click();
      await dialog.getByRole('button', { name: confirm }).click();
      await expect.poll(() => deletes.length).toBeGreaterThan(0);
    });
  }
});
