# Native iOS testing plan (Maestro)

Goal: every main flow in the real iOS app is tapped through on every PR, failures are
reviewed by agents before anyone is told, and the suite grows with the app.

## What already exists (don't redo)
- 1,685 unit tests (game money, voice parser, round planner, hooks).
- Playwright QA in the browser: 25 screens × 3 devices (layout, tap size, accessibility)
  and 20+ journeys against a mocked backend (`tests/qa/`).
- Missing: anything that runs the **native** app (keyboard, safe areas, Apple sign-in
  screen, WebView quirks, native plugins). That is what Maestro adds.

## 1. A backend the app can't hurt
The app must never write to production during tests.
- `tests/qa/fixtures.ts`: the QA suite's data and PostgREST handling, shared.
- `tests/native/server.ts` (Bun): serves auth (password sign-in), REST, RPC, edge
  functions and the realtime socket from those fixtures on `127.0.0.1:54321`.
  `POST /__scenario` picks a scenario per flow (pro/free, AI down, new account...);
  `GET /__writes` returns what the app saved, so flows check data, not just screens.
- CI builds the simulator app with `VITE_SUPABASE_URL=http://127.0.0.1:54321` and adds
  that host to the CSP in the test build only.

## 2. Flows (`.maestro/`)
Grouped by area, each starts by choosing its scenario:
| Area | Flows |
|---|---|
| Account | opening screen, wrong password message, sign in, sign out, onboarding (keyboard) |
| Round setup | say it and play → review → tee off (checks the saved round), AI down → offline parser, set up by hand, join by code |
| Scoring | enter scores, leaderboard, finish round → settle up |
| Social | friends, public profile, report + block |
| Account settings | profile edit, stats, paywall on free tier |
`.maestro/coverage.json` maps every route to its flows; a unit test fails if a route in
`App.tsx` has no flow (so new screens can't slip by untested).

## 3. Run
`ios-e2e.yml` on every PR: build → start mock server → boot iPhone 16 Pro → run all flows
(retry off). Artifacts: screenshots per step, JUnit, server write log, device log.

## 4. Agent review (no noise reaches you)
After each run, review agents read the artifacts and sort every failure into:
- **App bug**: real problem a golfer would hit → fix with a test, or report.
- **Test bug**: wrong selector/timing → fix the flow.
- **Environment**: runner/simulator problem → re-run once, report if it repeats.
A second agent checks the first's "app bug" calls against the code and screenshots
before anything is reported. Passing flows' screenshots are also reviewed for visual
problems (cut-off text, overlap with the Dynamic Island, keyboard covering buttons).

## 5. Adapt
When a PR changes a screen, the reviewer compares the diff with `coverage.json` and
adds or updates flows for what changed, in the same PR.
