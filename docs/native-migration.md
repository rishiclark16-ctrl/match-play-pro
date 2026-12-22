# Native migration: Capacitor to Expo / React Native

Branch `claude/friendly-davinci-nu41nj`, code in `native/`. The Capacitor app (`src/`, `ios/`) stays the shipping app until every switch gate below is met.

## Plan

- **Scorecard first**, then screens in usage order (sign-in, home, scorecard, results, play builder, the rest).
- **One engine.** `native/` imports the pure game/money code from `../src/lib` through tsconfig/Metro aliases (`@/*` → `../src/*`; `@/lib/logger` is shimmed). `native/src/engine/goldenRounds.ts` runs the golden money rounds on the native import. Never copy engine code.
- Same Supabase project, same bundle id `dev.matchgolf.app`, so the native build ships as an update to the existing app.
- The existing web/Capacitor app and its CI are untouched while this runs.

**Switch day:** follow [native-switch-runbook.md](native-switch-runbook.md) (pre-flight, TestFlight, submission, rollback, Android).

## Switch gates (all required)

1. Every Maestro flow in `native/.maestro` is green on CI, and there is a flow for each route in `native/.maestro/coverage.json`.
2. Golden money identical: `bun scripts/check-engine.ts` (10/10) and the on-device engine-check flow.
3. An offline round tested on a real course (score queue, resume, sync).
4. A TestFlight period on the native build with real rounds.
5. Same bundle id `dev.matchgolf.app`, and the Apple Watch blockers below are done.

## Route parity: web → native (checked 2026-12-22 after waves 6-10)

Read from `src/App.tsx` and `native/src/app`. "Done" means the screen exists with its main job, not that it has been tried on a device.

| Web route | Native | Status | What's left |
|---|---|---|---|
| `/` | `(tabs)/index` | Done | "Shared" rounds are listed with your own under Recent |
| `/auth` | `sign-in` | Done | Static demo card, no videos. Sign-in limit is 10 per 15 min per phone on the email form (web code: 5 per email, and Apple too) |
| `/play` | `play` | Done | |
| `/new-round` | `new-round` | Done | A group's house game isn't added automatically |
| `/join` | `join`, `join/[code]` | Done | QR scanning untested on a device |
| `/round/:id` | `round/[id]`, `round/[id]/chat`, `round/[id]/comments` | Done | Another phone's new side bets and presses depend on those tables being in the realtime publication (not checked) |
| `/round/:id/leaderboard` | `round/[id]/leaderboard` | Done | |
| `/round/:id/complete` | `round/[id]/complete` | Done | |
| `/round/:id/dashboard` | `round/[id]/dashboard` | Done | |
| `/watch/:roundId` | `watch/[roundId]` | Done | |
| `/tournament/new`, `/tournament/:id` | `tournament/new`, `tournament/[id]` | Done | v1 only (web `src/lib/tournament` on this branch has no v2 either) |
| `/profile` | `(tabs)/profile` | Done | |
| `/profile/:profileId` | `profile/[id]` | Done | |
| `/friends`, `/social` | `(tabs)/social` | Done | |
| `/groups` | Social tab, `groups/[id]` | Done | |
| `/groups/:groupId/house-game/*` (new, confirm, edit) | `groups/[id]/house-game/new`, `edit` (confirm is a step of `new`) | Done | A group's format is assigned, removed and copied on `groups/[id]` |
| `/my-formats`, `/new`, `/confirm`, `/:formatId/edit` | `my-formats`, `new`, `[id]/edit` | Done | No "active round" warning; no "Public" badge on Profile |
| `/stats` | `(tabs)/stats` | Done | |
| `/rounds` | `rounds` | Done | |
| `/onboarding` (and the app tutorials) | `onboarding` | Done | App, scorecard and AI builder tours; no missing-profile-row creation |
| `/privacy-policy`, `/terms-of-service`, `/support` | same | Done | |
| `*` (404) | `+not-found` | Done | |

Not native and not a route: universal links (broken on web too: no AASA file). Native-only: `engine-check`, `dev/ui`.

## Switch blockers that remain

The gates above still apply. On top of them:

1. **Feature parity:** every route has a native screen; the "What's left" notes above are the known differences.
2. **App Store build:** a dispatch-only pipeline exists (`native-testflight.yml`, lane `native_beta`, see "Shipping the native build") but has never been run, so signing of the app and watch targets is unproven.
3. **Android:** config, CI build and FCM code exist; nothing is deployed and there is no RevenueCat on Android (see "Android"). Decide whether the switch is iOS first.
4. **Sentry DSN:** owner decision. Without `EXPO_PUBLIC_SENTRY_DSN` in the release build nothing is reported; source maps also need `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`.
5. **Device testing:** nothing has been tried on a real phone: Apple Sign-In, purchases and restore, push delivery and tap routing, voice input, watch pairing and scoring, offline round on a course, upgrading over the Capacitor app (the old app keeps its session and any unsynced scores in web view storage, which the native app doesn't read, so expect a new sign-in and check the offline queue case).

## Existing users after the switch (wave 11 research)

**What the Capacitor app leaves behind.** Same bundle id, so the App Store update keeps the app container. The web view's data stays on disk under `Library/WebKit/WebsiteData/` for origin `capacitor://localhost` (Capacitor's default iOS scheme; `capacitor.config.ts` doesn't override it):
- Supabase session: `localStorage["sb-puqgbsxabcyxrbwwoznn-auth-token"]` (supabase-js v2 default storage key, `src/integrations/supabase/client.ts` sets `storage: localStorage` and no `storageKey`). JSON with `access_token`, `refresh_token`, `user`.
- Unsynced scores: IndexedDB `match-golf-offline`, store `pendingScores` (`roundId`, `playerId`, `holeNumber`, `strokes`, `timestamp`, `synced` 0/1; `src/lib/offlineDb.ts`), plus `cachedRounds` (not worth importing).
- The native app keeps its session in AsyncStorage and its queue under `match:score-queue:<roundId>`, so it sees none of this.

**Options.**
1. *Read WebKit's files directly* (sqlite under `WebsiteData/Default/<salt>/<origin hash>/LocalStorage`, IndexedDB likewise). Rejected: private, undocumented layout that changed in iOS 17 (salted origin folders); breaks silently.
2. *Hidden WKWebView reader* (recommended if we import at all). A small Expo module creates a `WKWebView` on `WKWebsiteDataStore.default()`, registers a `WKURLSchemeHandler` for `capacitor` that serves an empty page for `capacitor://localhost/`, then `evaluateJavaScript` reads `localStorage` and the `pendingScores` store and returns JSON. Public API only; WebKit itself resolves where the data lives. About 80 lines of Swift + one config entry. Run once on first launch (flag in AsyncStorage), then the JS side calls `supabase.auth.refreshSession({ refresh_token })` and merges scores into the native queue. Refresh-token reuse is not a problem: the old app no longer runs. Afterwards clear the old data (`removeData` for that origin) so the token isn't left on disk.
3. *Accept one sign-in.* Apple Sign-In is one tap for most users; email users retype a password. Unsynced scores are lost only if someone updates mid-round with no signal — rare, since the Capacitor app syncs on reconnect.

**Recommendation.** Ship the switch with option 3 and keep option 2 ready behind a flag, because the risk that matters is the lost-scores case, not the sign-in. Before switch day, ship one last Capacitor build that, on launch, flushes the IndexedDB queue (it already replays on reconnect) — that alone covers nearly everyone. Build the option 2 module only if device testing of a Capacitor → native upgrade shows real pending scores left behind.

**In the repo now:** `native/src/data/legacyImport.ts` (pure, `LEGACY_IMPORT_ENABLED = false`): `legacySessionKey()`, `parseLegacySession(raw)` → refresh token, `legacyScoresToQueues(rows)` → per-round native queues (unsynced, valid holes/strokes, latest per hole), `mergeQueues` (a newer native entry wins). Tests in `legacyImport.test.ts`. No native module, nothing calls it. Not verified on a device: the `capacitor://localhost` origin data actually being visible to a second WKWebView in the same container (it should be: same default data store, same origin).

## Apple Watch: switch blockers (from the Watch session)

1. Keep the iPhone bundle id `dev.matchgolf.app`.
2. The `MatchWatch` target (`dev.matchgolf.app.watchkitapp`, `WKCompanionAppBundleIdentifier` = `dev.matchgolf.app`, sources `ios/App/MatchWatch/{App,Core}`) must be embedded through the **"Embed Watch Content"** build phase (`dstSubfolderSpec` 16, `$(CONTENTS_FOLDER_PATH)/Watch`) plus a target dependency. `expo prebuild` regenerates `ios/`, so we need a **config plugin** (or `@bacons/apple-targets`) that ports `scripts/ios/add-watch-target.rb`, is idempotent and has a `--check` mode for CI.
3. `MARKETING_VERSION` and `CURRENT_PROJECT_VERSION` must be equal on the app and watch targets. Keep fastlane `ci_beta`'s `sync_watch_versions!`, `register_watch_bundle_id!` and `watch_ipa_check`, or reproduce them in EAS.
4. Phone side of pairing: a **local Expo Module (Swift)**. Copy `WatchSessionHub` from `ios/App/App/WatchBridgePlugin.swift` unchanged and activate it early from an `AppDelegateSubscriber`. Same JS API as today: `status()`, `sendPairing({tokenHash, userId})`, `signOut()`, events `needsPairing` and `statusChanged`; emit the pending ask on `OnStartObserving`. Then `src/lib/watchBridge.ts` swaps `registerPlugin` for the module.
5. In `xcodebuild` never pass `-sdk iphonesimulator`; use `-destination 'generic/platform=iOS Simulator'` (the flag breaks the embedded watch build). `native.yml` follows this.
6. Do not change `testflight.yml` or `appstore.yml` (the 3.6 release with the watch is pending). `native.yml` is separate and uses the newest stable Xcode (Expo 58 does not build under 26.3); `native-testflight.yml` refuses 26.2 (watch export bug).

Blockers 2 and 4 are built (`plugins/withWatchApp.js`, `modules/watch-bridge`) but have not been signed or paired on hardware from the native app.
`native.yml` builds the watch: prebuild runs `withWatchApp.js`, a step runs `--check` on the result, the unsigned simulator build embeds `MatchWatch.app` (the step fails unless it is in `Watch/` and built for `watchsimulator`), and compiler errors go to the job summary. Never run on CI yet.

### Deep links (must keep working)

- `matchgolf://play` must open say-it-and-play: it is the live In-App Event link.
- Port `routeForDeepLink(url)` (`src/hooks/useDeepLinks.ts`) with its tests. iOS puts the first path segment in the **host** (`matchgolf://round/ID` → host `round`), and `…/join?code=X` must pass the code. Also `matchgolf://tournament/ID`.
- Register the `matchgolf` scheme (already in `app.json`). `matchgolf://engine-check` opens the engine-check screen (flow 01).

## How to run

| What | Command |
|---|---|
| Golden rounds | `cd native && bun scripts/check-engine.ts` |
| Typecheck | `cd native && npx tsc --noEmit` (the one known error is `../src/lib/houseGame/engine.ts`; CI fails on anything else) |
| JS bundle | `cd native && npx expo export --platform ios` |
| Fake backend | `bun tests/native/server.ts` (127.0.0.1:54321; shared with the Capacitor suite; password `golf1234`, user `sam@example.com`) |
| Simulator build | `EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 npx expo prebuild --platform ios --clean`, add `NSAllowsLocalNetworking` to the generated Info.plist, `pod install`, `xcodebuild ... -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO` (see `native.yml`) |
| Flows | `maestro test native/.maestro` (macOS only; scenario via `subflows/start.yaml`, saved data via `scripts/writes.js`) |
| EAS (later) | `npx eas-cli build --profile development|preview|production` (`native/eas.json`) |

CI: `.github/workflows/native.yml` (job `check` on Linux, incl. `bun test ./src`; job `maestro` on macos-26 for PRs/main/manual).

Flows run in filename-number order: CI writes `native/.maestro/config.yaml` with `bun scripts/maestro-order.ts` (run it first locally too). `native/.maestro/coverage.json` lists each screen's flows or why it has none; `native/src/maestroCoverage.test.ts` fails on an unlisted screen or a missing flow (numbers in `expected` may be named before the file exists). Screenshots and the fake backend's request log are printed in the job log; decode with `scripts/maestro-screens-from-log.sh job.log out/`.

## testIDs the screens must provide (Maestro flows depend on them)

Use `testID` (becomes the iOS accessibility identifier) and keep an accessible label for VoiceOver.

| testID | Where | Used by |
|---|---|---|
| `engine-check-screen` | Engine check, reachable at `matchgolf://engine-check`; shows the text `N/N golden rounds match` | 01 |
| `auth-open-signin`, `auth-open-signup` | Landing: open the email form (`auth-back` returns) | 02, 03, 17 |
| `auth-email`, `auth-password`, `auth-submit` | Email sign-in fields and button | 02, 03 |
| `onboarding-screen`, `onboarding-next`, `onboarding-skip`, `onboarding-photo`, `onboarding-phone`, `onboarding-handicap`, `onboarding-tee-<colour>`, `onboarding-course-input`, `onboarding-course-N` | First-run questions | 17 |
| `privacy-screen` | Privacy Policy | 17 |
| `home-screen` | Home root, visible once signed in | 02, 03 |
| `round-card-live` | Home card for a live round (first one = the QA live round) | 03 |
| `scorecard-hole-13` (pattern `scorecard-hole-N`) | Scorecard header showing the current hole; the QA live round resumes on hole 13 | 03 |
| `score-increase` | The per-player "increase score" control (one per player row; flows use index) | 03 |
| `home-tournament` | Home row "Tournament" | 08 |
| `tournament-new`, `tournament-name`, `tournament-fee`, `tournament-code-input`, `tournament-round-N` | Start / join screen | 08 |
| `tournament-screen`, `tournament-code`, `tournament-standing-N` | Tournament leaderboard | 08 |
| `scorecard-tournament` | Scorecard link to the round's tournament | — |
| `scorecard-leaderboard`, `leaderboard-chat` | Scorecard link to the leaderboard; its "Round chat" button | 19 |
| `post-input`, `post-send`, `post-more-N`, `post-delete-N` | Round chat / comments (⋯ on others' posts, delete on own) | 19 |
| `moderation-report`, `report-reason-X`, `report-submit`, `report-done`, `moderation-block`, `block-confirm` | Report / block sheet | 11, 19 |

More are added with each flow (settle-up, play builder, paywall). Flow files must only reference ids in this table.

## Open issues

- **Watch pairing** (built, untested on hardware): `modules/watch-bridge` + `plugins/withWatchApp.js`.
- **RevenueCat**: `react-native-purchases` (replaces `RevenueCatPlugin.swift`); entitlement `Pro`, same products.
- **Push**: `expo-notifications` or native APNs with the existing `send-push` function; token registration to replace the Capacitor plugin.
- **Sentry** (done, `native/src/services/sentry.ts`): set `EXPO_PUBLIC_SENTRY_DSN` in release builds (nothing is sent without it). Source maps and dSYMs upload only when `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT` are all set (`native/plugins/withSentry.js`).
- **PostHog** (done, `native/src/services/analytics.ts`): same project and event names as the web app; off in development and against a local backend. Round creation must call `trackRoundCreated`.
- **Apple Sign-In**: `expo-apple-authentication` with `signInWithIdToken`; the iPad presentation patch may not be needed. Not automatable in Maestro (flows use email).
- **Offline queue**: IndexedDB (`offlineDb.ts`) → AsyncStorage/SQLite with the same per-hole latest-wins replay.
- **Voice scoring**: audio capture (`expo-audio`) to the `speech-to-text` edge function.
- **Other Capacitor plugins to replace**: haptics, keep-awake, contacts, app-launcher, in-app-review, status bar, QR scanning (camera).
- **Typecheck**: `../src/lib/houseGame/engine.ts(127,75)` TS2345 (PrimitiveValue null) is a shared-code error; fix it in `src/` and then tighten the CI filter.
- **`native.yml` Maestro job** hasn't run yet: the macOS steps (prebuild, ATS plist step, xcodebuild output path, Maestro) are modelled on `ios-e2e.yml` but only provable on CI. The Debug build loads JS from Metro unless a bundle is embedded; if the first run shows a red screen, switch to `--configuration Release` or run `expo export:embed` in a build phase.

## Tournaments (from the tournaments session, 2026-12-21)
v1 merged (PR #62); v2 (`claude/tender-galileo-4h8wv5`, b384bf2, ships in 3.7) adds `fetchMyTournaments` and `src/lib/tournament/live.ts`. The native port reuses the pure modules: `leaderboard.ts`, `fromBoard.ts`, `live.ts`. RPCs: `lookup_tournament(code)`, `set_round_tournament(round, code)`, `get_tournament_board(t)`. For live updates, call `setAuth` first, then subscribe to the private Realtime broadcast: topic `tournament:<id>`, event `scores`, `{private:true}`. Refetch the board on each event (400 ms debounce), with a 20 s poll and a refetch on resume as fallback. v2 also changes `PlayerCard`: the first + on an empty hole records par, and the native scorecard should match it.

Native (wave 4): `native/src/features/tournament/`, routes `/tournament/new` and `/tournament/[id]`, data in `native/src/data/tournament.ts` (calls `@/lib/tournament/api`; `live.ts`/`fetchMyTournaments` are v2 and not on this branch).
## Wave 4: round creation + say it and play
- `native/src/data/createRound.ts` (+ pure `createRoundRows.ts`): port of `useCreateSupabaseRound` (keep in step): client ids, `remapTeamPlayerIds`, seat 0 = creator, ghost net-par scores, delete-on-failure, invitee push. Not ported: "friend started a round" push and `round_created` analytics.
- `/play` (`native/src/features/play/`, also `matchgolf://play`): composer (mic is a disabled stub), `plan-round` via shared `@/lib/planRoundClient` (same capabilities, 15 s, offline `localParse` fallback), shared `buildDraft`, review with issues + one-tap fixes, "Not set up" notes, stake sheet, course/tee sheet, Tee off. Fixes that open teams or the Game Builder show a "coming soon" line.
- `@/lib/posthog` is shimmed (`native/src/shims/posthog.ts`, no-ops) and the logger shim accepts the web's 3-argument `error`.
- Push permission is asked once, after the first round created on the phone.
- Maestro flow `07-say-it-and-play.yaml` (fake backend's default plan).

## Wave 5: join, leaderboard, watch party
- `/join` (also `matchgolf://join?code=X`, `matchgolf://join/X`): public; signed out it keeps the code (1 h) and `PendingJoinResume` reopens it after sign-in. Seat picker via `list_open_seats` / `claim_guest_seat`. Home row "Join a round".
- Scorecard `RoundActions`: leaderboard, watch party (non-players), host "Invite your group" (once per round when the card has guests).
- `/round/[id]/leaderboard` (money and results from `computeRoundMoney`), `/watch/[roundId]` (chat, report/block). Watch-party notifications now open `/watch/:id`.
- `data/moderation.ts` mirrors web `useModeration` (keep in step); social screens should use it.
- testIDs: `home-join`, `join-code-input`, `join-continue`, `seat-picker`, `seat-option-N`, `seat-watch`, `invite-send-N`, `invite-done`, `scorecard-leaderboard`, `scorecard-watch`, `standing-N`, `game-card-<type>`, `watch-party-screen`, `watch-input`, `watch-send`, `moderation-menu-N`. Flows 12, 13.

## Wave 7: QR, links, push parity
- `features/qr/`: `parseQr` (join / friend / bare code), scanner (`expo-camera`, needs a native rebuild), QR display (`react-native-qrcode-svg` + `react-native-svg`). Mounted on Join, Home, Friends tab (scan + "My QR code") and the scorecard's `RoundActions` ("Show QR"). The camera can't run in the simulator: scanning is untested on a device.
- `app/+native-intent.ts` → `features/links/deepLinks.ts` rewrites `matchgolf://` links (native copy of `routeForDeepLink`, keep in step). Universal links are not configured (`matchgolf.dev` serves no AASA).
- `data/roundPush.ts`: "X is on the course" after `createRound`, "Friends teed off" on the first score (`useWatchPartyBroadcast` in `useRound`).
- testIDs: `home-scan-qr`, `join-scan-qr`, `friend-scan-qr`, `friend-my-qr`, `scorecard-join-qr`, `join-qr`, `friend-qr`, `qr-scanner`, `qr-cancel`. Flow 21.
## Manual setup parity (wave 7)
- `native/src/features/setup/setupExtras.ts` (pure, tested) + `SetupExtrasUI.tsx`: best-ball team picker, handicap mode (from the course with playing handicap via `@/lib/handicapUtils`, or strokes by hand → `manual_strokes`), mixed tees (`tee_sets` + per-player `tee_set_id`), front/back nine on an 18-hole card, net or gross for every game, Wolf blind multiplier 2×/3×. Applied over `toCreateInput` in `useNewRound`; teams remapped by `buildRoundRows` (`remapTeamPlayerIds`).
- `/play` review: "Pick the teams" fix opens `features/play/TeamPickSheet.tsx` (`teamPairings`) and applies `teamsFor` overrides.
- Maestro `native/.maestro/22-team-setup.yaml` (not run yet).
- Vegas birdie flip has no toggle (the engine applies it always, as on web).
## Wave 7: groups, contacts, friend QR, season standings
- `features/groups/`: create/edit (`GroupFormSheet`), delete, running tab with settle-up (`ledger.ts`, `GroupTab`). There is no "leave group" (nor on the web: only the owner sees a group). **Differs from the web on purpose:** a recorded payment reduces the debt. The web's `useGroupLedger` moves the payer further down, so settling there doubles balances (still to fix in `src/`).
- `features/friends/`: contacts matching (`expo-contacts`, matched on the last 10 digits) and a QR of `matchgolf://social?tab=friends&add=CODE` (`qrcode-generator`, drawn with Views), which fills the code field.
- `features/stats/SeasonLeaderboard.tsx`: `get_season_leaderboard`; tap a friend for `get_head_to_head`.
- testIDs: `group-edit`, `group-delete`, `group-guest-hcp`, `group-guest-add`, `group-your-tab`, `tab-player-N`, `tab-settle-N`, `settle-cash|venmo|cashapp`, `group-settle-all(-confirm)`, `friends-contacts`, `friends-my-code`, `my-friend-code`, `contacts-sync`, `season-rival-N`, `head-to-head`. Flow 20 (fixture options `ledger`, `season`).
## Shipping the native build (wave 8)

Full switch-day steps: [native-switch-runbook.md](native-switch-runbook.md). Since wave 8, `main` went to **3.7** (submitted 2026-12-22 from the Capacitor app), so the native app must be **3.8 or higher**; the version notes below predate that.

Mac-free, manual only. Nothing runs on push; the Capacitor app (`testflight.yml`, `ci_beta`) is still what ships.

**What to run:** Actions → **Native TestFlight** (`.github/workflows/native-testflight.yml`) → Run workflow (optional "What to test" text). Same secrets as the Capacitor upload: `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` (Admin-role key).

**What it does** (macos-26, newest stable Xcode like `native.yml`, fails on 26.2):
1. `npm ci`; gate: golden money rounds, `scripts/check-ios-config.ts`, `bun test ./src`.
2. `expo prebuild --clean` against production (no fake-backend URL), then `withWatchApp.js --check` and the config check on the prebuilt `ios/`; `pod install`; watch check again.
3. `scripts/appstore/certs.mjs revoke-ci` (old "Created via API" dev certificates).
4. `fastlane native_beta` (`native/fastlane/Fastfile`, run from `native/` with `BUNDLE_GEMFILE=../ios/App/Gemfile`): API-key auth; refuses if `expo.version` in `app.json` is not above the live App Store version (an approved version's train is closed); build number = latest TestFlight build for that version + 1, set on the app and MatchWatch targets; registers `dev.matchgolf.app.watchkitapp` if needed; automatic (cloud-managed) signing on team YPMSN56J9D; archive + export; `watch_ipa_check.rb` (now takes the IPA's app folder, `Payload/MATCH.app`); `upload_to_testflight` without waiting for processing. IPA + dSYMs kept 14 days.

**Version:** `native/app.json` `expo.version` is **3.7** (live train is 3.6). Bump it when 3.7 ships from the Capacitor app first. The Capacitor and native builds share Apple's build-number sequence per version, so either can upload.

**Version/build strategy (checked wave 11).** `expo.version` is the marketing version and must be above the live App Store version (fastlane refuses otherwise; the live train is 3.6, `main`'s Capacitor app is also 3.6). There is no `ios.buildNumber` in `app.json` on purpose: prebuild writes `CURRENT_PROJECT_VERSION = 1`, and `native_beta` replaces it on the app and MatchWatch targets with latest TestFlight build for that version + 1. **Bug fixed:** Expo wrote `CFBundleShortVersionString` `3.7` and `CFBundleVersion` `1` into Info.plist as literals, which override the build settings, so every native upload would have been build (1) and `watch_ipa_check` would have refused it (the watch's plist reads the build setting). New `plugins/withVersionFromBuildSettings.js` (last in `app.json` plugins) writes `$(MARKETING_VERSION)` / `$(CURRENT_PROJECT_VERSION)`; `check-ios-config.ts --prebuilt` fails if they are literals (`versionKeyProblems`, test `src/config/versionKeys.test.ts`). Same bug the Capacitor app had in P3.4. On switch day: if the Capacitor app has shipped 3.7 by then, bump `expo.version` first. Android `versionCode` is still 1 (no Play release yet).

**Parity re-checked on a fresh prebuild (wave 11):** `ITSAppUsesNonExemptEncryption=false`, camera/contacts/microphone/photos/speech usage strings (the expo-camera/-audio/-image-picker plugin strings win over the `app.json` copies; the parity check only requires each key), `applinks:`/`webcredentials:matchgolf.dev` (same as the Capacitor entitlement; the domain still serves no AASA, so universal links don't work in either app). `NSSpeechRecognitionUsageDescription` is kept for parity although the native app uses the `speech-to-text` function, not on-device recognition.

**Config parity** (`bun scripts/check-ios-config.ts`, `--prebuilt ios` for a prebuilt project; logic + tests in `src/config/iosConfigParity.ts`): `matchgolf` URL scheme, every `NS*UsageDescription` the Capacitor app has, `ITSAppUsesNonExemptEncryption=false`, display name "MATCH Golf", no ATS arbitrary loads, background modes (only push beyond the Capacitor app's), entitlements (Sign in with Apple, `applinks/webcredentials:matchgolf.dev`, `aps-environment` production), RevenueCat key equals the Xcode build setting. Fixed in `app.json`: camera, contacts, photos and speech usage strings, encryption flag, associated domains, display name, ATS, and `expo-audio` `enableBackgroundPlayback: false` (it added an `audio` background mode, an App Review 2.5.4 risk).

**Not proven (never run):** the workflow itself; cloud-managed signing of the Expo project + watch target (same mechanism as `ci_beta`, different project); the Release archive with `withSentry` (map upload is skipped without Sentry secrets); `app_store_build_number(live: true)` lookup; the App Store Connect upload. Checked on Linux only: `ruby -c`, YAML parse, prebuild into a temp copy → config check + watch check pass, `MARKETING_VERSION = 3.7` on all targets. The App Store listing, screenshots and review submission still go through `appstore.yml` (`submit-release` with the native build's number).
## Wave 6: first run
- `/sign-in` is the landing (`features/auth/AuthLanding.tsx`, web `AuthLanding`; static demo with Reduce Motion, Forest ground, no videos) and opens the email form. Sign-up/sign-in errors come from `@/lib/authErrors`.
- `/onboarding` (`features/onboarding/`): name (required) → photo (`expo-image-picker`) → phone → handicap → tees → home course. Once ever: `seenStore.ts` ports `tutorialsSeen` (keep in step); AuthGate redirects only when the profile says not onboarded and this phone never finished, and never from a public route.
- `/privacy-policy`, `/terms-of-service`, `/support`: public; copy lives in `features/legal/content.ts` (a test fails when the web pages drift).
- Not ported: creating a missing profile row.
## Wave 6: AI Game Builder (house games + saved formats)

- `native/src/features/builder/`: `model.ts` (pure, tested: low-confidence rules start off, "N of M selected", `suggestFormatName`, `validateConfig`, Pro gate = group house games Pro, free users get one personal format), `api.ts` (same `parse-house-game` call and `personal_game_formats` / `house_games` writes as the web hooks), `BuilderScreen` (describe with text + MicButton → confirm with rule toggles/values, browse all rules → saved), `EditScreen`, `FormatsListScreen`, `GroupHouseGameCard`, `SavedFormatPicker`.
- Routes: `/my-formats`, `/my-formats/new` (`prefill`, `returnTo`), `/my-formats/[id]/edit`, `/groups/[id]/house-game/new|edit`.
- Entry points: Profile "My games" (`profile-my-games`), group screen house game card/button, manual setup Games step "My games" picker (played as a `house` game via shared `buildGamesFromToggles` `selectedPersonalFormat`; `/new-round?formatId=` preselects), `/play` fixes that open the builder go to `/my-formats/new?prefill=`.
- testIDs: `builder-description`, `builder-mic`, `builder-parse`, `builder-confirm`, `builder-found`, `builder-name`, `rule-toggle-<id>`, `builder-save`, `builder-saved`, `builder-done`, `builder-start-round`, `builder-edit`, `builder-edit-save`, `builder-delete`, `formats-screen`, `formats-build`, `format-item-N`, `group-build-house-game`, `group-house-game`, `setup-format-N`, `setup-format-build`. Flows 15, 16.
- Not built: the "active round" warning on edit. Group house game isn't auto-added in manual setup (web adds it when the setup is for a group).
- Scorecard parity (wave 6) testIDs: `open-side-bets`, `side-bet-pick-<type>`, `side-bet-amount-N`, `side-bet-winner-<playerId>`, `side-bet-description`, `side-bet-save`, `side-bet-<type>`, `open-game-settings`, `game-settings-<type>`, `game-stake-<type>`, `game-settings-save`, `breakdown-player`, `breakdown-game`, `breakdown-game-<label>`, `press-notice`, `offline-banner`. Flow 18.
## Android (wave 8)

In the repo: `dev.matchgolf.app`, adaptive icon (made from the iPhone app icon), `matchgolf://` (from `scheme` in `app.json`), unneeded permissions blocked, `.github/workflows/native-android.yml` (debug-signed release APK for arm64; compile check only, no emulator or Maestro).

Build locally (JDK 17+, Android SDK): `cd native && npx expo prebuild --platform android --clean && cd android && ./gradlew assembleRelease`. Prebuild rewrites the `android`/`ios` scripts in `package.json`; don't commit that.

### Push (FCM): owner steps, in order

1. Firebase console: create a project, add an Android app with package `dev.matchgolf.app`.
2. Download `google-services.json` into `native/` and commit it (client ids, not a secret). `app.config.js` picks it up; without it the app builds but gets no push token.
3. Project settings → Service accounts → Generate new private key. Save the whole JSON as the Supabase Edge Function secret `FCM_SERVICE_ACCOUNT`. Never commit it. The "Firebase Cloud Messaging API (V1)" must be enabled (it is by default on new projects).
4. Deploy `send-push` (`index.ts` **and** `fcm.ts`) and `weekly-recap`. **Do this before any Android build reaches a user:** the deployed versions send every token to APNs, which rejects an FCM token and then deletes it.
5. Test on a real phone: enable notifications, check a `device_tokens` row with `platform = 'android'`, receive a push, tap it (app closed and in the background).

`weekly-recap` is still iPhone only (it now skips Android tokens).

### RevenueCat: not built

Purchases are iPhone only (`supported()` in `services/purchases.ts`), so Android has no paywall purchases. Needed: a Play Console app with the monthly and yearly subscriptions; a Play Store app in RevenueCat (needs a Google service-account key with Play API access) with those products on the `Pro` entitlement; its public SDK key (`goog_…`) used by `purchases.ts` on Android. The webhook and `sync-subscription` work by user id and entitlement, but check the product ids they record.

### Before a Play release

Upload keystore and an AAB with all ABIs (the template signs release builds with the debug key); Play data safety and account-deletion forms; Apple sign-in isn't offered on Android (email only, so Apple-only accounts can't sign in there); walk every screen on a device (keyboard avoidance, including inside sheets, has not been seen on an Android device; five screens in auth/profile/builder still avoid the keyboard on iPhone only); Maestro on an emulator.
Upload keystore and an AAB with all ABIs (the template signs release builds with the debug key); Play data safety and account-deletion forms; Apple sign-in isn't offered on Android (email only, so Apple-only accounts can't sign in there); walk every screen on a device (keyboard avoidance is only set for iOS); Maestro on an emulator.

## Backend for the native app (read-only check of production, 2026-12-22)

Checked against project `puqgbsxabcyxrbwwoznn`. **Nothing was applied, deployed or written.**

**Present:** every table and RPC the native app calls, including `finish_round`, `set_round_games`, `list_open_seats`, `claim_guest_seat`, `mark_tutorial_seen` and the tournament RPCs, all executable by `authenticated`. Realtime publishes `rounds`, `players`, `scores`, `presses`, `prop_bets`, `round_messages`, `watch_party_members` and `watch_party_messages`; tournaments use a private broadcast, whose policy exists. The policies allow the normal cases of `device_tokens` upsert (`android` passes the platform check), `content_reports`, `group_settlements` (payer or group owner), `personal_game_formats` (own rows, public read) and `round_spectators`.

**Gaps, with a migration written for each (owner approves, then apply):**

| Migration | Gap | Effect today |
|---|---|---|
| `20261223000000_realtime_round_comments` | `round_comments` is not in `supabase_realtime` | New comments appear only after a reload |
| `20261223000100_avatars_select_own` | No SELECT policy on `storage.objects`, which an `upsert: true` upload needs | Avatar upload is refused (web and native). No avatar object is newer than 2026-04-21; the policy was dropped 2026-04-27 |
| `20261223000200_device_token_reassign` | A token left under another account can't be upserted | The second account on a phone gets no pushes |

The last two were reproduced and then fixed on a throwaway local Postgres with stand-in tables (each file also runs twice cleanly). Not tried against Supabase's storage service.

**Edge functions (deploy needs approval):**

| Function | Deployed | Repo |
|---|---|---|
| `send-push` | v17, APNs only | Adds FCM (`fcm.ts`, secret `FCM_SERVICE_ACCOUNT`). Behind |
| `weekly-recap` | v9, reads every token | Reads `platform = 'ios'` only. Behind |
| `speech-to-text` | v15 | Matches (read through, not byte-compared) |

Deploy `send-push` and `weekly-recap` before any Android user (see "Android").

**Not checkable from here:** edge function secrets. `device_tokens` has **0 rows** in production. One possible cause: if `APNS_ENV` is not `production`, APNs rejects App Store tokens as `BadDeviceToken` and `send-push` deletes them. Check that secret, and `REVENUECAT_SECRET_KEY`, in the dashboard.

**Not fixable by migration:** Supabase cannot filter realtime DELETE events, so the `round_id` filters don't deliver a cleared score or deleted message to other phones reliably (not tested).

**Policies looser than they should be (web and native; unchanged, owner to decide):**
- `house_games` insert checks only `owner_id`, so any user can create one for any group without one.
- `group_settlements` insert accepts `from_profile_id = me` for any group; `group_ledger_entries` insert accepts any creator of the round, for any group.
- `friendships` update lets the requester accept their own request.
- The `weekly-recap` secret is written in `20260415000002_weekly_recap_cron.sql`: rotate it.

**Also:** a second `round_spectators` upsert of the same row is refused (no UPDATE policy); the app ignores it and the row already exists. Production has `site_waitlist`, `tournament_live`, `tournament_v3` and the `plan-tournament` functions, which this branch doesn't contain.
