# Switch day: Capacitor app → React Native app (iPhone + Watch)

Step-by-step for the owner and Claude. Background: [native-migration.md](native-migration.md), [apple-watch.md](apple-watch.md), [testflight-ci.md](testflight-ci.md). Written 2026-12-22 from the code and workflows; **nothing in this runbook has been run end to end**. Re-check versions and states before acting.

**Who:** **O** = owner (dashboards, devices, decisions). **C** = Claude (code, workflow runs, checks). A step marked **NOT VERIFIED** has never been done or could not be checked from the repo.

## Facts that shape the day (as of 2026-12-22)

- `main` is at **3.7**, which was submitted to App Review from the Capacitor app (submission `b5ed11ad`). `native/app.json` also says 3.7, so **the native app must ship as 3.8 or higher**.
- The native app needs **iOS 16.4+** (Expo SDK 58); the Capacitor app supports 15.0. People on 15.0–16.3 stay on the last Capacitor version, so the backend must keep working for it.
- `native-testflight.yml` passes **no Sentry variables**. As written, the native build reports no crashes, whatever secrets exist.
- Users will have to **sign in again** (the native app doesn't read web view storage). Unsynced scores stay behind.
- `native_beta` only uploads to TestFlight. Submission is the App Store workflow's `submit-release`, which **releases automatically** on approval.
- Keep `ios/` in the repo after the switch: the native build compiles the watch app from `ios/App/MatchWatch`, uses `ios/App/Gemfile` and `watch_ipa_check.rb`, the App Store tasks upload screenshots from `ios/App/fastlane`, and rollback needs the whole project.

## 0. Decisions before anything

| # | Decision | Who |
|---|---|---|
| 0.1 | Drop iOS 15.0–16.3 for new versions (no way around it on SDK 58). Count affected users in PostHog first. | O decides, O/C count (NOT VERIFIED) |
| 0.2 | iPhone first, Android later (section 7). Recommended. | O |
| 0.3 | Accept one sign-in; leave `LEGACY_IMPORT_ENABLED = false` (recommended in native-migration.md). Revisit only if step 3.2 shows scores being lost often. | O |
| 0.4 | Sentry in the native build: yes is recommended. Needs a DSN, plus auth token/org/project for source maps. | O |
| 0.5 | Release style: automatic (what the script does), or manual / phased, set by hand in step 4.6. Recommended: phased. | O |

## 1. Pre-flight: every blocker and how to check it

All must pass before step 3.

| # | Blocker | How to verify | Who | State |
|---|---|---|---|---|
| 1.1 | Branch has everything on `main` | `git fetch && git log HEAD..origin/main --oneline`; merge `main` in (today only `CLAUDE.md` conflicts). Read the new commits for web features to port (e.g. tournaments v2: `src/lib/tournament/live.ts` is not on `main` yet). | C | behind `main` |
| 1.2 | Feature parity | Route table in native-migration.md against `src/App.tsx` on `main`; owner accepts the "What's left" notes. | C, O accepts | refresh needed |
| 1.3 | Linux checks | `cd native && bun scripts/check-engine.ts` (10/10), `bun scripts/check-ios-config.ts`, `bun test ./src`, `npx tsc --noEmit` (one known error), `npx expo export --platform ios` | C | run on every wave |
| 1.4 | macOS build with the watch embedded | `native.yml` green, both jobs, on the commit to ship (PR or manual run). | C | NOT VERIFIED on current head |
| 1.5 | Every Maestro flow green, every route covered | `native.yml` `maestro` job; `native/.maestro/coverage.json` has no "pending" entries or unaccepted "no flow" reasons. | C | NOT VERIFIED (most flows never run) |
| 1.6 | Golden money on a phone | TestFlight build: open `matchgolf://engine-check`, all rounds match. | O | step 3 |
| 1.7 | Sentry wired | Add `EXPO_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` to the job `env` in `native-testflight.yml` (PR), add the secrets (the DSN secret for the Capacitor build is `VITE_SENTRY_DSN`; same value works if it's the same Sentry project). | C edits, O adds secrets | **not done** |
| 1.8 | Version is above the store | Set `expo.version` in `native/app.json` to **3.8** (or above whatever is live or in review). The lane only refuses versions at or below the *live* one, so it would not stop a 3.7 while 3.7 is still in review. | C | says 3.7 |
| 1.9 | Purchases recorded server-side | Supabase → Edge Functions → Secrets has `REVENUECAT_SECRET_KEY`. Without it every native purchase shows "Your purchase is being confirmed" until the webhook lands. | O | NOT VERIFIED (not set as of P3.13) |
| 1.10 | Realtime for presses and side bets | `select tablename from pg_publication_tables where pubname = 'supabase_realtime';` includes `presses` and `prop_bets`. If not, another phone's presses/bets appear only after a reload (C writes a migration, O approves). | C | NOT VERIFIED |
| 1.11 | Supabase won't pause | Project `puqgbsxabcyxrbwwoznn` is active; a free project pauses when idle (Pro fixes that). Review fails if sign-in is down. | O | check on the day |
| 1.12 | `native-testflight.yml` can be dispatched | GitHub shows "Run workflow" only for workflows on the default branch, so the native branch must be **merged to `main`** first (step 2). | C, O approves merge | not merged |
| 1.13 | Signing secrets | `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` (Admin key). Already used by `testflight.yml`. | O | present for Capacitor |
| 1.14 | Privacy manifest and labels | The Capacitor app has `ios/App/App/PrivacyInfo.xcprivacy`; `native/app.json` declares none. Run `npx expo prebuild`, compare the generated manifest, port the entries via `ios.privacyManifests` if missing. App Store privacy labels: the same SDKs' data types, confirm unchanged. | C, O for labels | NOT VERIFIED |

## 2. Merge, then the last Capacitor release

The plan calls for a "flush build" so queued scores reach the server before the update. **The shipping app already does this**: `useOfflineSync` replays the IndexedDB queue on launch when online (since 3.2), if the user is signed in. No new code is needed for flushing. The last Capacitor release is still worth shipping because `main` lacks fixes made on this branch.

| Step | What | Who |
|---|---|---|
| 2.1 | PR the native branch to `main`. It changes `src/` too: the group-tab settle-up sign fix (`netBalanceOf`) is not on `main` yet. CI and QA green. | C, O approves |
| 2.2 | Merging runs `testflight.yml` (`native/**` is not in its ignore list) and uploads a Capacitor build. To release the web fixes, bump `MARKETING_VERSION` to the next version (run `scripts/ios/add-watch-target.rb` after), then use 3.9 or higher for native. If you don't, the upload fails once 3.7's train closes; that red run is harmless. | O decides, C does |
| 2.3 | Review backend changes in the merge. Do **not** deploy `send-push` / `weekly-recap` just because they changed; that's Android (section 7). | C |
| 2.4 | If shipping it: submit with App Store task `submit-release` and wait until it is live for a few days, so most users update. | C runs on O's word |

Limits of the flush: a user who never opens the app with signal before updating loses those scores. Scores are the only queued data.

## 3. First native TestFlight and internal testing

### 3.1 Run it (C, on O's word)

- Actions → **Native TestFlight** → Run workflow, branch `main`, input `changelog` = what to test, e.g. "React Native build. Sign in again. Test scoring, offline, money, watch."
- **Don't run it while `testflight.yml` is running**: both revoke CI development certificates and both take build numbers from Apple.

Success means all of:
1. Gate step passes (golden rounds, iOS config, unit tests).
2. `withWatchApp.js --check` and `check-ios-config.ts --prebuilt` pass.
3. Log shows `IPA check: … dev.matchgolf.app 3.8 (N) embeds dev.matchgolf.app.watchkitapp 3.8 (N)` and `MATCH (native) 3.8 (N) uploaded to TestFlight`.
4. The build finishes processing in App Store Connect (the lane doesn't wait) and internal testers get it. Apple emails any rejected entitlement or missing purpose string.

Likely first-run failures (NOT VERIFIED): cloud signing of the Expo project and watch target, Xcode `latest-stable` behaviour, Sentry upload.

### 3.2 Upgrade test (O, with a phone + paired watch)

Do this first, on a phone that has the **App Store** app installed, signed in, with the watch app working:

- [ ] Airplane mode in the old app, score a hole, close it. Install the TestFlight build over it (turn data on only to install, and don't open the old app). Expected: that score is **not** carried over. Note how it looks.
- [ ] First launch: landing screen, no crash, no blank screen.
- [ ] Sign in with Apple lands in the **same account** (rounds, friends, Pro). Also sign in once with email.
- [ ] Onboarding is not shown again.

### 3.3 Checklist (O; all NOT VERIFIED on any device)

Scoring and money:
- [ ] Create a round by voice (`/play`), and by hand; tee off.
- [ ] Voice score a hole; tap-score; clear a score; Wolf pick if playing.
- [ ] Airplane mode: score 3 holes, banner shows queued count; kill the app; reopen (cached round); data on; scores sync and show on a second phone.
- [ ] Money on the scorecard matches the old app / web for the same round.
- [ ] Finish round (refuses while scores are still saving), results, share text and image.
- [ ] Add to group tab, settle up, balance goes toward zero.
- [ ] Tournament: start, second group joins by code, leaderboard.
- [ ] Offline round on a real course (switch gate 3).

Purchases (TestFlight purchases are sandbox and free):
- [ ] Paywall shows both prices; buy monthly; Pro unlocks.
- [ ] Delete and reinstall, **Restore purchases** works.
- [ ] An existing subscriber is Pro right after sign-in. Redeem code sheet opens.

Push (needs two accounts):
- [ ] Permission state after upgrade; allow if asked; a `device_tokens` row is updated.
- [ ] Receive an invite, a score push and a match-over push; tap with the app closed and in the background.

Watch (more cases in apple-watch.md, "Check the connection design"):
- [ ] Watch app updates and stays or gets signed in without opening anything on the watch first.
- [ ] Live round shows; score with the Digital Crown, appears on the phone; money sheet matches.
- [ ] Sign out on the phone signs the watch out; sign in pairs again.

Links, camera, other:
- [ ] From Notes/Safari: `matchgolf://play` (the live In-App Events use it), `matchgolf://join?code=…`, `matchgolf://tournament/ID`, app closed and open.
- [ ] Scan a join QR and a friend QR; add from contacts; profile photo.
- [ ] Report and Block still work (App Review 1.2). Delete account works on a throwaway account.
- [ ] Every screen on a small iPhone and on an iPad (the listing supports iPad); nothing under the Dynamic Island, home bar or keyboard.
- [ ] A crash or logged error appears in Sentry; PostHog shows events.

**Exit:** a TestFlight period with real rounds (switch gate 4), no money mismatch, no lost scores. Fix, rerun 3.1 (new build number), retest what changed.

## 4. App Store submission

### 4.1 Before (C)

- App Store task `status`: no open review submission (Apple allows one per app). `submit-release` also sends every draft custom product page and draft In-App Event, so check what's in draft (`event-status`).
- `appstore/description.txt` and `listing.json` are applied by the submit; check they're current and true of the native app.

### 4.2 What's New (draft, O edits)

> We've rebuilt MATCH from the ground up. Your rounds, friends, groups and Pro subscription are all on your account. Sign in once after updating to pick up where you left off.

Add real user-visible fixes only. Don't claim it's faster unless measured on a device.

### 4.3 App Review notes (draft, O puts them in App Store Connect → the version → App Review Information; no script sets them)

> This version is a rewrite of the iPhone app in React Native. Features, bundle ID and subscriptions are unchanged.
>
> Sign-in: Sign in with Apple, or the demo account: [email] / [password] (tap "Already have an account? Sign in").
>
> Apple Watch: the watch app is a companion and connects through the iPhone app. Sign in on the iPhone and it pairs on its own. Before that it shows "Open MATCH on your iPhone to connect". To see it with data, start a round on the iPhone and open MATCH on the watch.
>
> Purchases: MATCH Pro (monthly and yearly) is offered from Profile. Camera is used to scan QR codes, the microphone for voice scoring, contacts to find friends.

**O:** check the demo account signs in on the TestFlight build and has a round in it.

### 4.4 Screenshots

No upload is required for the rewrite: `submit-release` re-uploads the committed set (iPhone, iPad, Watch) from `ios/App/fastlane/screenshots/en-US/`, and the watch app's sources are unchanged. **O** compares them with the native screens; if something visibly differs (Apple expects screenshots to match the app), C recaptures. There is no native capture script.

### 4.5 Submit (C, on O's explicit word)

Actions → **App Store** → task `submit-release`, `app_version` = 3.8 (your number), `build_number` = the tested **native** build (both pipelines share numbering, so confirm it came from a Native TestFlight run), `release_notes` = 4.2. Success: the log lists screenshots uploaded and `Sent N item(s) to App Review`.

### 4.6 Right after (O)

- App Store Connect → the version: choose phased release and/or manual release if wanted (0.5). Set manual release only **after** submitting: the script sets the release type to automatic on every submit. NOT VERIFIED that both can still be changed while waiting for review.
- **Once approved and released:** C changes `testflight.yml` to manual dispatch only (PR), so pushes to `main` stop uploading Capacitor builds. Don't delete it. Don't do this earlier: you may need a Capacitor hotfix while the native app is in review.
- Watch Sentry, PostHog, `ai_round_fallback`, webhook deliveries and support mail for a week.

## 5. Rollback

Apple has **no rollback** to an earlier binary. Removing the app from sale doesn't change installed copies.

**If not yet released:** pull the submission in App Store Connect, or don't release it. Nothing changes for users.

**If released and bad:**
1. **O:** pause phased release (stops further automatic updates; manual updates still get it).
2. **Prefer fixing forward:** fix, Native TestFlight, `submit-release` with the next version.
3. **Or ship Capacitor again (allowed):** same bundle ID and signing, so it installs as an ordinary update. It needs a **higher** version than the native release (e.g. native 3.8 → Capacitor 3.9):
   - C: set `MARKETING_VERSION` in `project.pbxproj`, run `ruby scripts/ios/add-watch-target.rb`, merge to `main` (or dispatch `testflight.yml`), then `submit-release` with that build.
   - O: ask Apple for an expedited review if scoring or money is broken.
   - Then bump `native/app.json` above it before the next native upload.

What a user goes through on rollback (NOT VERIFIED):
- Scores queued in the native app and not yet synced are not read by the Capacitor app: lost.
- The old web view data is still there. The old session may work or they sign in again.
- **Risk:** scores that were unsynced in the old app at switch time are still in IndexedDB, and the Capacitor app will replay them, possibly overwriting a later correction (the upsert has no timestamp check). If rolling back, C should first add a cut-off that drops queued entries older than the switch.
- The watch app goes back with the phone app; expect it to re-pair.

Backend: keep edge functions and migrations compatible with both apps throughout; then nothing server-side needs rolling back.

## 6. One-page order

1. O: decisions (0). 2. C: fix 1.7, 1.8, 1.14, merge `main` into the branch, get `native.yml` green. 3. O approves merge to `main` (2). 4. O approves the last Capacitor release, if any. 5. C: Native TestFlight (3.1). 6. O: upgrade test and checklist (3.2, 3.3). 7. O says submit; C runs `submit-release` (4). 8. O releases; C disables automatic Capacitor uploads (4.6).

## 7. Android (separate, not part of switch day)

Nothing below is deployed or tested on a device. Details: native-migration.md, "Android".

| # | Step | Who |
|---|---|---|
| 7.1 | Play Console account and app `dev.matchgolf.app`. New personal accounts may need a closed test with a minimum number of testers before production (check the current Play rule). | O |
| 7.2 | `native-android.yml` green (never run on CI). | C |
| 7.3 | Firebase project, Android app; commit `native/google-services.json`; save the service account as Supabase secret `FCM_SERVICE_ACCOUNT`. | O, C commits |
| 7.4 | Deploy `send-push` (`index.ts` + `fcm.ts`) and `weekly-recap`, after comparing with the live versions; check iPhone push still arrives. | C, O approves |
| 7.5 | Set `ANDROID_PUSH_READY = true` in `native/src/services/push.ts` (only after 7.4). | C |
| 7.6 | Purchases: Play subscriptions, RevenueCat Play app and `goog_` key, code in `services/purchases.ts` (not built), or ship Android free and say so. | O, C |
| 7.7 | Upload keystore, AAB with all ABIs (today: debug-signed arm64 APK); set `versionCode`; a release workflow (none exists). | O keeps the key, C builds |
| 7.8 | Data safety form, account deletion URL, content rating, listing text and Android screenshots. | O, C drafts |
| 7.9 | Walk every screen on real devices (keyboard, back button, insets); Maestro on an emulator. | O, C |
| 7.10 | Apple sign-in isn't offered on Android, so Apple-only accounts can't sign in there. Decide before launch. | O |
