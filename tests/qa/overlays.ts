/**
 * Checks on whatever popup is open: sheets, dialogs, menus, tours.
 * Chromium reports no safe areas, so `iphoneInsets` turns on a real iPhone's
 * (Dynamic Island 59pt, home bar 34pt); without it, home-bar clipping is invisible.
 */
import type { Page } from '@playwright/test';

export const HOME_BAR = 34;

export async function iphoneInsets(page: Page): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride' as never, { insets: { top: 59, topMax: 59, bottom: HOME_BAR, bottomMax: HOME_BAR } } as never);
}

/** Stands in for the iOS keyboard, which covers the page without resizing it. Call before goto. */
export async function fakeKeyboard(page: Page): Promise<{ open: () => Promise<void> }> {
  await page.addInitScript(() => {
    const vv = Object.assign(new EventTarget(), { height: 0, offsetTop: 0, scale: 1, kb: 0 });
    Object.defineProperty(vv, 'height', { get: () => window.innerHeight - vv.kb });
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
  });
  return { open: async () => {
    await page.evaluate(() => {
      const vv = window.visualViewport as unknown as { kb: number } & EventTarget;
      vv.kb = 300;
      vv.dispatchEvent(new Event('resize'));
    });
    await page.waitForTimeout(400);
  } };
}

/** Every control in the open popup that a finger can't reach, plus a panel that runs off screen. */
export async function overlayProblems(page: Page): Promise<string[]> {
  return page.evaluate(async homeBarPt => {
    // With the keyboard up, the screen ends where it starts and the home bar is behind it.
    const vh = window.visualViewport?.height ?? window.innerHeight;
    const homeBar = vh < window.innerHeight ? 0 : homeBarPt;
    const vw = window.innerWidth;
    const phone = vw <= 600;
    const shown = (el: Element) => {
      const r = el.getBoundingClientRect(), s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05;
    };
    const CONTROLS = 'button:not([disabled]), a[href], input:not([type="hidden"]), textarea, select, [role^="menuitem"], [role="option"], [role="switch"], [role="tab"]';
    const roots = Array.from(document.querySelectorAll('body *')).filter(el => {
      if (!shown(el) || el.closest('nav, [data-sonner-toaster]')) return false;
      if (/^(dialog|alertdialog|menu|listbox)$/.test(el.getAttribute('role') ?? '')) return true;
      const s = getComputedStyle(el);
      return s.position === 'fixed' && Number(s.zIndex) >= 40 && el.getBoundingClientRect().height > 120;
    }).filter(el => el.querySelector(CONTROLS));
    // The one opened last sits on top.
    const root = roots.filter(r => !roots.some(o => o !== r && o.contains(r))).pop();
    if (!root) return ['no popup is open'];
    const out: string[] = [];
    const name = (el: Element) => `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') || (el as HTMLElement).innerText || el.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`;
    const p = root.getBoundingClientRect();
    const backdrop = p.height >= window.innerHeight; // full screen on purpose; its controls are checked below
    if (!backdrop && (p.top < -1 || p.bottom > vh + 1 || p.left < -1 || p.right > vw + 1)) out.push(`panel runs off screen (top ${Math.round(p.top)}, bottom ${Math.round(p.bottom)} of ${vh}, left ${Math.round(p.left)}, right ${Math.round(p.right)} of ${vw})`);
    for (const el of Array.from(root.querySelectorAll(CONTROLS))) {
      if (!shown(el)) continue;
      el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' as ScrollBehavior });
      await new Promise(r => requestAnimationFrame(r));
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      if (r.top < -1 || r.bottom > vh + 1 || r.left < -1 || r.right > vw + 1) { out.push(`${name(el)} is cut off (top ${Math.round(r.top)}, bottom ${Math.round(r.bottom)} of ${vh}, right ${Math.round(r.right)} of ${vw})`); continue; }
      // Middle, then just inside the top and bottom edges: half a button under the nav is still a bug.
      const over = [r.top + r.height / 2, r.top + 5, r.bottom - 5]
        .map(y => document.elementFromPoint(x, y))
        .find(hit => hit && !el.contains(hit) && !hit.contains(el) && !el.closest('label')?.contains(hit)
          && !hit.closest('a')); // text links have padded hit areas that may brush a neighbour
      if (over) out.push(`${name(el)} is covered by ${over.tagName.toLowerCase()}.${String(over.getAttribute('class')).slice(0, 50)}`);
      if (phone && r.bottom > vh - homeBar + 1) out.push(`${name(el)} sits on the home bar (bottom ${Math.round(r.bottom)} of ${vh})`);
      if (phone && r.top < 54) out.push(`${name(el)} is under the Dynamic Island (top ${Math.round(r.top)})`);
    }
    return out;
  }, HOME_BAR);
}
