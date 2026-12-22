# Native migration: Capacitor to Expo / React Native

Branch `claude/friendly-davinci-nu41nj`, code in `native/`. The Capacitor app (`src/`, `ios/`) stays the shipping app until every switch gate below is met.

## Plan

- **Scorecard first**, then screens in usage order (sign-in, home, scorecard, results, play builder, the rest).
- **One engine.** `native/` imports the pure game/money code from `../src/lib` through tsconfig/Metro aliases (`@/*` → `../src/*`; `@/lib/logger` is shimmed). `native/src/engine/goldenRounds.ts` runs the golden money rounds on the native import. Never copy engine code.
- Same Supabase project, same bundle id `dev.matchgolf.app`, so the native build ships as an update to the existing app.
- The existing web/Capacitor app and its CI are untouched while this runs.

## Switch gates (all required)

1. Every Maestro flow in `native/.maestro` is green on CI, and there is a flow for each route in `.maestro/coverage.json`.
2. Golden money identical: `bun scripts/check-engine.ts` (10/10) and the on-device engine-check flow.
3. An offline round tested on a real course (score queue, resume, sync).
4. A TestFlight period on the native build with real rounds.
5. Same bundle id `dev.matchgolf.app`, and the Apple Watch blockers below are done.

## Apple Watch: switch blockers (from the Watch session)

1. Keep the iPhone bundle id `dev.matchgolf.app`.
2. The `MatchWatch` target (`dev.matchgolf.app.watchkitapp`, `WKCompanionAppBundleIdentifier` = `dev.matchgolf.app`, sources `ios/App/MatchWatch/{App,Core}`) must be embedded through the **"Embed Watch Content"** build phase (`dstSubfolderSpec` 16, `$(CONTENTS_FOLDER_PATH)/Watch`) plus a target dependency. `expo prebuild` regenerates `ios/`, so we need a **config plugin** (or `@bacons/apple-targets`) that ports `scripts/ios/add-watch-target.rb`, is idempotent and has a `--check` mode for CI.
3. `MARKETING_VERSION` and `CURRENT_PROJECT_VERSION` must be equal on the app and watch targets. Keep fastlane `ci_beta`'s `sync_watch_versions!`, `register_watch_bundle_id!` and `watch_ipa_check`, or reproduce them in EAS.
4. Phone side of pairing: a **local Expo Module (Swift)**. Copy `WatchSessionHub` from `ios/App/App/WatchBridgePlugin.swift` unchanged and activate it early from an `AppDelegateSubscriber`. Same JS API as today: `status()`, `sendPairing({tokenHash, userId})`, `signOut()`, events `needsPairing` and `statusChanged`; emit the pending ask on `OnStartObserving`. Then `src/lib/watchBridge.ts` swaps `registerPlugin` for the module.
5. In `xcodebuild` never pass `-sdk iphonesimulator`; use `-destination 'generic/platform=iOS Simulator'` (the flag breaks the embedded watch build). `native.yml` follows this.
6. Do not change `testflight.yml` or `appstore.yml` (the 3.6 release with the watch is pending). `native.yml` is separate and pins Xcode 26.3 like them.

`native.yml` does not build the watch yet: its prebuild has no MatchWatch target until blocker 2 is done.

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

CI: `.github/workflows/native.yml` (job `check` on Linux; job `maestro` on macos-15 for PRs/main/manual).

## testIDs the screens must provide (Maestro flows depend on them)

Use `testID` (becomes the iOS accessibility identifier) and keep an accessible label for VoiceOver.

| testID | Where | Used by |
|---|---|---|
| `engine-check-screen` | Engine check, reachable at `matchgolf://engine-check`; shows the text `N/N golden rounds match` | 01 |
| `auth-email`, `auth-password`, `auth-submit` | Email sign-in fields and button | 02, 03 |
| `home-screen` | Home root, visible once signed in | 02, 03 |
| `round-card-live` | Home card for a live round (first one = the QA live round) | 03 |
| `scorecard-hole-13` (pattern `scorecard-hole-N`) | Scorecard header showing the current hole; the QA live round resumes on hole 13 | 03 |
| `score-increase` | The per-player "increase score" control (one per player row; flows use index) | 03 |
| `home-tournament` | Home row "Tournament" | 08 |
| `tournament-new`, `tournament-name`, `tournament-fee`, `tournament-code-input`, `tournament-round-N` | Start / join screen | 08 |
| `tournament-screen`, `tournament-code`, `tournament-standing-N` | Tournament leaderboard | 08 |
| `scorecard-tournament` | Scorecard link to the round's tournament | — |

More are added with each flow (settle-up, play builder, paywall). Flow files must only reference ids in this table.

## Open issues

- **Watch pairing**: needs the config plugin and Swift Expo Module above (the Capacitor plugin `WatchBridgePlugin.swift` doesn't exist in the prebuild project).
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
