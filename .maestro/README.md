# Maestro: native iOS tests

These flows drive the real app (Capacitor build) on an iOS simulator. They catch
what the browser QA suite (`tests/qa/`) can't: native sign-in screens, the
keyboard covering buttons, safe areas and the Dynamic Island.

- CI: `.github/workflows/ios-e2e.yml`, on PRs to `main` and by hand (Actions →
  iOS e2e → Run workflow). Screenshots and a JUnit report are in the
  `maestro-results` artifact.
- Local (Mac): `bun run build && npx cap sync ios`, build the App scheme for a
  simulator in Xcode, then `maestro test .maestro` (install:
  `curl -fsSL https://get.maestro.mobile.dev | bash`). `maestro studio` helps
  write new steps.
- The app talks to a **fake backend** (`tests/native/server.ts`, same data as the
  browser QA suite), never production. Each flow starts with
  `subflows/start.yaml` and a `SCENARIO` (JSON `BackendOptions`: `tier`, `ai`,
  `auth`, `onboarded`...). Sign-in password is `golf1234`. `scripts/writes.js`
  sets `output.tables` to what the app saved, for `assertTrue` checks.
- Run the backend locally: `bun tests/native/server.ts`; build the app with
  `E2E_MOCK_BACKEND=1 VITE_SUPABASE_URL=http://127.0.0.1:54321 bun run build`.
- Every route must be in `coverage.json` (`src/lib/maestroCoverage.test.ts`).
- Writing selectors: match visible text or the `aria-label`. iOS merges a
  tappable row's text, so use regex (`".*Jack Turner.*"`). Flow `name:` must not
  contain ":" (breaks the artifact upload).
- Reviewing a CI run from a session that can't download artifacts: the job log
  carries the fake backend's requests and every screenshot;
  `scripts/maestro-screens-from-log.sh job.log out/` turns them back into JPEGs.
- Apple sign-in can't be automated on a simulator; flows use email sign-in.
