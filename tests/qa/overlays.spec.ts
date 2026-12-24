/**
 * Popups: fully on screen with a real iPhone's safe areas, every control reachable,
 * closable, and gone once closed. Tours show once, even if the app is quit mid-tour.
 */
import { test, expect, type Page } from '@playwright/test';
import { mockBackend, R_LIVE, type BackendOptions } from './mockBackend';
import { iphoneInsets, overlayProblems } from './overlays';

async function open(page: Page, path: string, opts: BackendOptions = {}) {
  await mockBackend(page, opts);
  await iphoneInsets(page);
  await page.goto(path);
  await page.locator('[data-splash]').waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {});
}
const settled = (page: Page) => page.waitForTimeout(800);

test.beforeEach(({}, info) => { test.skip(info.project.name === 'ipad', 'phones'); });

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
