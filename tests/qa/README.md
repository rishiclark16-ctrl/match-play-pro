# QA suite

Automated UI/UX checks that run on every pull request (`qa` job in `.github/workflows/ci.yml`).
Nothing touches production: the backend is mocked in the browser (`mockBackend.ts`) with a
fictional foursome, a live round, a finished round and the Sonoma GC course card.

## What it checks

**Every screen, at three sizes** (iPhone SE 375pt, iPhone Pro Max 440pt, iPad 1032pt) — `screens.spec.ts`:

| Check | Fails when |
|---|---|
| Renders | the error boundary shows, or the page is blank |
| Console | a new `console.error` or uncaught exception |
| Overflow | something sticks out past the screen edge or the page scrolls sideways |
| Tap targets | a button, link or input is smaller than Apple's 44×44pt |
| Dynamic Island | on phones, a button, field or toast sits in the top 54pt (under the island / status bar) |
| Accessibility | a new serious/critical WCAG 2 A/AA violation (axe-core), colour contrast included — the app is used in full sun |

A full-page screenshot of every screen is attached to the HTML report.

**Core journeys** (phone sizes) — `journeys.spec.ts`: say a round → review → Tee off (and the
round, players and team ids the app writes), the offline fallback, Pro games on a free account,
manual setup, the centre tab, entering a score, and the settle-up total for a team match.
Also: toasts sit below the island, onboarding's Next stays above the keyboard (simulated by
shrinking `visualViewport`) and onboarding and the scorecard tour show once.

**Popups** — `overlays.spec.ts`: opens popups on both phones with a real iPhone's safe areas (and a faked
keyboard) and fails if any part is off screen, covered, under the home bar, can't be closed, or comes back.

**Button sweep** (opt-in, not in CI) — `sweep.spec.ts`: on 18 screens, taps every visible control
one at a time from a fresh load and reports what it did (navigated, changed the screen, sent a
write, or nothing), plus the size, overflow and island checks on whatever it opened (sheets,
dialogs). Fails only on a crash or console error. Use it before a release:

```bash
QA_SWEEP=1 QA_CHROMIUM=/opt/pw-browsers/chromium bunx playwright test -c playwright.qa.config.ts tests/qa/sweep.spec.ts --project=iphone-se
```

"NOTHING HAPPENED" on the current tab or an already-selected option is expected. An element
reported under the island at `top` < 30 after the sweep scrolled it into view is a scroll artifact.

## Known debt (the baseline)

`baseline/<device>/<screen>.json` lists the issues that already existed when the suite was added.
They don't fail the run; anything **new** does. When you fix some, the run notes "known issue(s)
gone" — record the smaller baseline so they can't come back:

```bash
UPDATE_QA_BASELINE=1 bun run test:qa
```

Never re-record to make a new issue pass. Fix it.

## Run locally

```bash
bun run test:qa                                   # starts vite on 127.0.0.1:4173
QA_CHROMIUM=/opt/pw-browsers/chromium bun run test:qa   # cloud containers (repo pins its own Playwright)
bunx playwright show-report qa-report             # screenshots + failures
QA_DUMP=1 bun run test:qa -- --grep stats         # print every finding with colours/sizes
```

In CI the report and screenshots are uploaded as the `qa-report-<run>` artifact.
