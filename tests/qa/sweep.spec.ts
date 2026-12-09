/**
 * Button sweep (opt-in: QA_SWEEP=1). On each screen, taps every visible button
 * and link one at a time from a fresh load and records what happened:
 * - a crash (error boundary) or console error,
 * - nothing at all (no navigation, no change on screen, nothing sent),
 * - what it opened (a sheet, a dialog) failing the size, overflow or
 *   Dynamic Island checks.
 * The report is printed and attached; it fails only on crashes and console errors.
 *
 *   QA_SWEEP=1 QA_CHROMIUM=/opt/pw-browsers/chromium bunx playwright test -c playwright.qa.config.ts tests/qa/sweep.spec.ts --project=iphone-pro-max
 */
import { test, expect, type Page } from '@playwright/test';
import { mockBackend, R_DONE, R_LIVE } from './mockBackend';
import { watchConsole, tapTargets, overflow, islandCollisions, type Finding } from './audit';

const SCREENS: { name: string; path: string; onboarded?: boolean }[] = [
  { name: 'home', path: '/' },
  { name: 'play', path: '/play' },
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
  { name: 'join', path: '/join' },
  { name: 'watch', path: `/watch/${R_LIVE}` },
  { name: 'friend-profile', path: '/profile/u-jack' },
  { name: 'onboarding', path: '/onboarding', onboarded: false },
];

const SEL = 'button:not([disabled]), a[href], [role="button"], [role="tab"], [role="switch"], [role="radio"]';

async function settle(page: Page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.locator('[data-splash]').waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(900);
}

async function labels(page: Page): Promise<string[]> {
  return page.evaluate(sel => {
    const out: string[] = [];
    for (const el of Array.from(document.querySelectorAll(sel))) {
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      if (!r.width || !r.height || st.visibility === 'hidden' || st.display === 'none') continue;
      if (r.bottom < 0 || r.top > window.innerHeight * 4) continue;
      const name = (el.getAttribute('aria-label') || (el as HTMLElement).innerText || '').trim().replace(/\s+/g, ' ').slice(0, 50);
      out.push(name);
    }
    return out;
  }, SEL);
}

test.beforeEach(({}, info) => {
  test.skip(!process.env.QA_SWEEP, 'opt-in: QA_SWEEP=1');
  test.skip(info.project.name === 'ipad', 'phones');
});
test.setTimeout(15 * 60_000);

for (const screen of SCREENS) {
  test(`sweep ${screen.name}`, async ({ page }, testInfo) => {
    const backend = await mockBackend(page, { onboarded: screen.onboarded });
    await page.goto(screen.path);
    await settle(page);
    const names = await labels(page);
    const report: string[] = [];
    const crashes: string[] = [];

    for (let i = 0; i < names.length; i++) {
      const consoleFindings: Finding[] = watchConsole(page);
      if (i > 0) { await page.goto(screen.path); await settle(page); }
      const el = page.locator(SEL).filter({ visible: true }).nth(i);
      if (!(await el.count())) continue;
      const label = names[i] || `#${i}`;
      const beforeUrl = page.url();
      const beforeHtml = await page.evaluate(() => document.body.innerHTML.length + ':' + document.body.innerText.length);
      const writesBefore = backend.writes.length;
      try {
        await el.scrollIntoViewIfNeeded({ timeout: 2_000 });
        await el.click({ timeout: 3_000 });
      } catch (e) {
        report.push(`  ? "${label}": could not tap (${String(e).split('\n')[0].slice(0, 90)})`);
        page.removeAllListeners('console'); page.removeAllListeners('pageerror');
        continue;
      }
      await page.waitForTimeout(900);
      const crashed = await page.getByText(/something went wrong/i).count();
      const afterHtml = await page.evaluate(() => document.body.innerHTML.length + ':' + document.body.innerText.length);
      const moved = page.url() !== beforeUrl;
      const changed = afterHtml !== beforeHtml;
      const sent = backend.writes.length > writesBefore;
      const findings = [...consoleFindings, ...(moved ? [] : [...(await tapTargets(page)), ...(await overflow(page)), ...(await islandCollisions(page))])];
      if (crashed) crashes.push(`"${label}" crashed the screen`);
      // Requests cut off by the next reload show up as "Failed to fetch"; not the app's fault.
      for (const f of consoleFindings) if (!/Failed to fetch/.test(f.key)) crashes.push(`"${label}": ${f.key}`);
      const what = moved ? `→ ${new URL(page.url()).pathname}` : changed ? 'changed screen' : sent ? 'sent a write' : 'NOTHING HAPPENED';
      const extra = findings.filter(f => f.kind !== 'console').map(f => `${f.key} (${f.detail})`);
      report.push(`  ${what === 'NOTHING HAPPENED' ? '!' : ' '} "${label}": ${what}${extra.length ? `\n      ${extra.join('\n      ')}` : ''}`);
      page.removeAllListeners('console'); page.removeAllListeners('pageerror');
    }

    const text = `[${testInfo.project.name}] ${screen.name} (${names.length} controls)\n${report.join('\n')}`;
    console.log(text);
    await testInfo.attach(`${screen.name}-sweep.txt`, { body: text, contentType: 'text/plain' });
    expect(crashes).toEqual([]);
  });
}
