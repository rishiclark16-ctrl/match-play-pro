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
- The account flow signs in to **production** with the shared e2e account
  (`E2E_EMAIL` / `E2E_PASSWORD` override it). Don't add flows that create
  rounds until e2e points at a Supabase branch.
- Apple sign-in can't be automated on a simulator; flows use email sign-in.
