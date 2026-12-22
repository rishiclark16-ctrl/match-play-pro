# MATCH for Apple Watch

Score a round from the wrist and see the money, without taking the phone out of the bag.

Status: **first version built, not yet on a watch.** It compiles and its core logic is unit-tested on Linux; the SwiftUI part is built and screenshotted by the `Apple Watch` GitHub workflow on macOS. Nothing has run on a real watch yet.

## What it does (v1)

- **Live rounds**: the rounds you play in or created in the last 3 days that are still live. With one, it opens straight onto it.
- **Hole screen**: par, yardage, stroke index; each player's score for the hole, handicap-stroke dots (•) and their total to par. Opens on the first hole still missing a score, like the phone scorecard.
- **Score entry**: tap a player, turn the Digital Crown (or − / +), Save. It starts on the player's net par (par + their strokes on the hole), names the score (Birdie, Bogey…), then moves on to the next player without a score and closes when the hole is done. Success haptic on every save.
- **Money** ($ button): net per player, per game, and who pays whom: the same numbers as every phone screen.
- **No signal**: scores are saved on the watch at once and sent when the connection returns, even if the app was closed in between.
- **Who can score**: the round's creator and named scorekeepers, the same rule the database enforces. Everyone else sees the scores read-only.

Not in v1: Wolf partner picks, side bets (greenies, snake), starting or finishing a round, complications, the round's chat.

## How it fits together

```
iPhone (Capacitor app)                         Apple Watch (SwiftUI, watchOS 10+)
  useWatchPairing ─ status / sendPairing ─▶ WatchBridgePlugin ═WatchConnectivity═▶ PhoneLink
        │                                                                          │
        └─ POST watch-api/pair ──▶ one-time token ─────────────────────────────▶  WatchAPI.pair
                                                                                   │  POST /auth/v1/verify
                                                                                   ▼  (the watch's OWN session)
                                    Supabase ◀── GET watch-api/rounds, watch-api/round?id=
                                             ◀── POST rest/v1/scores (upsert, RLS: scorekeepers)
```

- **One money calculation.** The watch has no money code. `watch-api` runs the app's `computeRoundMoney` from a generated bundle (`supabase/functions/watch-api/engine.bundle.js`, built from `src/lib/watch/watchRound.ts` by `bunx bun@1.3.9 scripts/watch/build-engine.ts`: use the bun version CI pins, other versions rename variables and fail the check). CI fails if the bundle is stale, so any change to `src/lib/games` must be followed by a rebuild and a redeploy of `watch-api`.
- **Its own session.** The phone never sends its own tokens. Supabase rotates refresh tokens and revokes the whole family when one is reused, so sharing one would sign the phone out. Instead `watch-api/pair` mints a single-use magic-link token (`auth.admin.generateLink`; no email is sent) and the watch exchanges it for its own session, stored in the watch Keychain. Signing out on the phone signs the watch out (queued `userInfo`, delivered in order).
- **Late or stale tokens.** The token goes over `transferUserInfo`, which is guaranteed and in order but opportunistic: the system can hold it for a while (watch out of range, power saving). It can be stale when it arrives, so the watch never gets stuck on one:
  - **Lifetime.** A `generateLink` token lives as long as the project's **Email OTP Expiration** (Dashboard: Auth → Providers → Email). Supabase's default is **3600 s (1 hour)**, and Supabase refuses more than 86400 s (1 day). The project's own value can't be read with the tools available here, so check it in the dashboard before release; the default is enough, because a stale token is recovered from (below). Tokens are single use, and each new one replaces the user's previous one (GoTrue keeps one magic-link/recovery token per user: a password-reset email requested meanwhile also invalidates it).
  - **Watch.** A token the server refuses (`PairFailure.tokenRejected`: expired, used or replaced) makes the watch ask the phone for a fresh one (`needsPairing`, carrying `askedAt` and the refused token's hash). A token that couldn't be tried (no signal, 5xx, 429: `tryLater`) is kept and tried again when the app next becomes active. A duplicate delivery isn't redeemed twice. Asks are spaced at least 20 s apart and stop after 3 refused tokens in a row until the app is opened again (`PairingGate` in `Core/API.swift`), so a broken server can't make the devices loop. The ask goes as a message when the phone is reachable (wakes the iPhone app) and as queued `userInfo` otherwise; it stays open until the watch has a session and is re-sent when WatchConnectivity activates or the phone comes into range.
  - **Phone.** An ask is answered even inside the one-token-a-minute cooldown, and the watch's word beats its application context (which can arrive after the message). If the refused token isn't the last one the phone sent and that one went out less than 5 minutes ago, the phone waits (`pending`): the newer token is behind the old one in the queue, and minting another would invalidate it. Asks older than 10 minutes count as a plain check. Simultaneous checks share one token request. The plugin keeps an ask that arrives before the web app listens (see "The phone plugin" below).
- **Polling, not realtime, and only on screen.** watchOS doesn't allow the websocket Realtime needs outside audio apps, so the open round refreshes every 15 s and after each save. watchOS also suspends the app a few seconds after the wrist drops, so the poll only runs while the app is active (`LivePoller` in `Core/ScoreSync.swift`, driven by the scene phase). Whenever the app becomes active again (wrist raised, launch, back from another app) it sends any unsent scores, then refreshes the rounds and the open round at once; polling restarts from there and stops when the app leaves the foreground. Nothing is polled with the wrist down. A workout session would keep the app running through the round; not used (product decision pending).
- **Score writes** are the phone's exact upsert (`scores` on `player_id,hole_number`), under the same RLS.
- **The phone plugin** (`WatchBridgePlugin.swift`). A singleton `WatchSessionHub` owns the WCSession and is activated when the plugin loads (it can also be activated from the app delegate with `WatchSessionHub.shared.activate()`, which would let a background wake from the watch reach it before the web view exists; the app delegate doesn't do that yet). It implements `sessionDidBecomeInactive` / `sessionDidDeactivate` and re-activates after a deactivate (switching watches). `isPaired` / `isWatchAppInstalled` are only trusted after `activationDidComplete(.activated)` and until the session goes inactive. Payloads from JS are stripped of nulls and non-property-list values. An ask from the watch is kept in UserDefaults (deduplicated by `askedAt`, cleared when a token is sent or the watch reports a session) and delivered to JS as a retained `needsPairing` event (Capacitor `retainUntilConsumed`, so it waits for a listener) and in `status().pendingAsk`. A sign-out before activation completes is remembered and sent on activation.
- **The watch side of WatchConnectivity** (`PhoneLink.swift`). Payloads are decoded on WatchConnectivity's own queue into Sendable values (`PhoneCommand`, `PairingAsk`, `WatchSessionStatus` in `Core/Models.swift`, unit-tested) and only those hop to the main actor. When the system wakes the app in the background to deliver a pairing or sign-out, SwiftUI's `.backgroundTask(.watchConnectivity)` runs `finishBackgroundDelivery()`, which returns as soon as nothing is pending and every command is handled (including the token exchange), and after 8 s at most: an uncompleted background task eats the app's budget and gets it killed. An exchange cut short is retried when the app is opened.
- **Connectivity on the watch** is judged only from URLSession results (a failed request is "offline", a good one clears it); `NWPathMonitor` always reports unsatisfied on watchOS and isn't used.

## Code

| Path | What |
| --- | --- |
| `ios/App/MatchWatch/Core/` | Platform-independent Swift (models, API client, offline queue, scorecard rules, demo data). A Swift package (`Package.swift`) so it builds and tests anywhere: `cd ios/App/MatchWatch && swift test` |
| `ios/App/MatchWatch/App/` | SwiftUI app, WatchConnectivity (`PhoneLink`), Keychain session store |
| `ios/App/MatchWatch/Tests/` | 36 XCTest cases: payload decoding, scorecard rules, auth refresh/retry, score upsert shape, offline queue, polling only while active (`LivePoller`), stale-token handling (`PairFailure`, `PairingGate`), WatchConnectivity payloads |
| `ios/App/App/WatchBridgePlugin.swift` | iPhone side of WatchConnectivity (Capacitor plugin `WatchBridge`) |
| `src/lib/watchBridge.ts`, `src/hooks/useWatchPairing.ts` | When the phone pairs (start, resume, the watch asks, watch changes) and signs the watch out |
| `src/lib/watch/watchRound.ts` | The watch's round payload, built with the app's own transforms, money and resume-hole logic |
| `supabase/functions/watch-api/` | `pair`, `rounds`, `round` |
| `scripts/ios/add-watch-target.rb` | Adds/updates the `MatchWatch` target, its scheme and the embed in `App.xcodeproj`. Idempotent; `--check` in CI |

**Adding a Swift file:** put it in `App/` or `Core/` and run `gem install xcodeproj && ruby scripts/ios/add-watch-target.rb`. CI fails until you do.

**Bumping the version:** the watch app's version and build must equal the iPhone app's. After changing `MARKETING_VERSION`, run the script again (CI checks). `increment_build_number` in fastlane already updates every target's build number.

## Running it

- **Demo mode** (no account, no network): launch with `-demo rounds|hole|entry|money`. The CI workflow uses it for screenshots (artifact `watch-screenshots-N`).
- **On a Mac:** open `ios/App/App.xcworkspace`, pick the `MatchWatch` scheme and a watch simulator. To pair for real, run the `App` scheme on an iPhone with a paired watch and sign in.

## Before the first release with the watch app

**Status (2026-12-21):** merged to `main` (PR #49). **3.6 (9)**, with the watch app, was **submitted for App Review** on 2026-12-21 (Waiting for Review, automatic release), with the four watch screenshots. Scoring from the watch and the money sheet were tried on real hardware first.

1. ~~Deploy `watch-api`~~ Done: v2, 2026-12-10 (Supabase MCP `deploy_edge_function` with `index.ts` + `engine.bundle.js`; `verify_jwt` stays on; redeploy the same way after a bundle rebuild). Pairing on a real iPhone + Apple Watch **works** (owner, 2026-12-16, TestFlight 3.5 (10)): the watch signed in through the `generateLink` → `/auth/v1/verify` exchange and showed the live round's scores.
2. ~~Bundle ID and signing~~ Done: `ci_beta` registered `dev.matchgolf.app.watchkitapp` and cloud signing signed both targets in the first TestFlight build with the watch, **3.5 (10)**, 2026-12-11 (dispatched on the watch branch). See [Building and shipping](#building-and-shipping).
3. ~~Apple Watch screenshots~~ Committed 2026-12-16: `01…04_WatchUltra_0N.png` (rounds, hole, score entry, money; 422×514, from the `Apple Watch` run on `ff59e25`) in `ios/App/fastlane/screenshots/en-US/`. They reach App Store Connect when the App Store task `submit-release` runs: see [App Store screenshots](#app-store-screenshots).
4. App Review sees a watch app that says "Open MATCH on your iPhone to connect": that is expected for a companion app, but mention it in the review notes.
5. **Check the connection design on real hardware** (`transferUserInfo` and background delivery don't work in the Simulator):
   - ~~First pairing and live scores~~ Done 2026-12-16 (3.5 (10)). Still to try: scoring on the watch (Digital Crown → Save shows on the phone) and the money sheet against the phone's money.
   - Pair with the phone app closed and the watch app closed: the token should arrive and be redeemed in the background.
   - Make a token stale (pair, then put the watch in airplane mode, sign in again on the phone so a newer token is sent, wait), then reconnect: the watch should ask for and get a fresh token without opening the phone app.
   - Kill the iPhone app, open the watch app signed out: the ask should wake the phone app and pair, or pair the next time the phone app is opened.
   - Wrist down for a minute during a round while someone else scores on their phone, wrist up: the round should refresh at once.
   - Score with no signal, close the watch app, reconnect, open it: the queued scores should go first.
   - Confirm the project's Email OTP Expiration in the dashboard (default 3600 s).

## Building and shipping

The watch app ships inside the iPhone app: there is no separate App Store record, build or upload. Every `testflight.yml` run (push to `main`, or by hand) archives the `App` scheme, which builds `MatchWatch` first (target dependency) and copies it into `App.app/Watch/` ("Embed Watch Content"). Setup and secrets: `docs/testflight-ci.md`.

**What CI does for the watch** (`ios/App/fastlane/Fastfile`, lane `ci_beta`):

- **Xcode 26.3**, pinned in `testflight.yml` and `watch.yml` (the `Apple Watch` workflow's Linux job fails if they differ). App Store uploads need Xcode 26 since April 2026; 26.2 is banned because its export breaks with a watch target (FB21322904). The watch build in `watch.yml` therefore uses the release toolchain.
- **Project order after `pod install`:** `testflight.yml` re-runs `scripts/ios/add-watch-target.rb`, which keeps "Embed Watch Content" right after Copy Bundle Resources, ahead of CocoaPods' `[CP] Embed Pods Frameworks` (otherwise Xcode stops with "Cycle inside App"). It normally prints "Already up to date"; anything else shows as a warning on the run.
- **Bundle ID:** before archiving, `ci_beta` looks up `dev.matchgolf.app.watchkitapp` with the App Store Connect API key and registers it ("MATCH Golf Watch") if it isn't there. An existing ID is left alone, so this is safe on every run.
- **Version and build:** after setting the build number, `ci_beta` copies the App target's `MARKETING_VERSION` / `CURRENT_PROJECT_VERSION` to `MatchWatch` on the runner (Apple rejects a mismatch). The committed project already keeps them equal (`add-watch-target.rb`, checked by `watch.yml`).
- **Signing:** cloud-managed (the default) signs both apps automatically: no profiles to manage, no `provisioningProfiles` map. The `.p12` fallback (`IOS_DIST_CERT_P12_BASE64`) fetches an App Store profile for each bundle ID and signs each target with its own.
- **IPA check before upload** (`ios/App/fastlane/watch_ipa_check.rb`): the run stops, with the reason, unless `Payload/App.app/Watch/MatchWatch.app` is there with bundle ID `dev.matchgolf.app.watchkitapp`, the iPhone app's version and build, `WKApplication = true`, `WKCompanionAppBundleIdentifier = dev.matchgolf.app` and a code signature. You can run it on a downloaded IPA: `ruby ios/App/fastlane/watch_ipa_check.rb MatchGolf.ipa`.
- **Info.plist and icon:** `ios/App/MatchWatch/Info.plist` holds `WKApplication` (and the export-compliance answer); everything else is generated from build settings. Never put version keys in it. The icon is one opaque 1024×1024 PNG in `Assets.xcassets/AppIcon.appiconset`; `add-watch-target.rb` fails if either is wrong.

**What the owner has to do:** nothing new for signing, as long as the App Store Connect key is still the Admin team key. If the first run says the watch bundle ID "is not available", another team registered it: ask Apple Developer Support, or register a different suffix before the first release (it can't change afterwards). If it is a permissions error, check the key's role. The watch screenshots, App Review notes and description below are the owner's part of the first release.

**What only a real run can prove** (nothing here could run on macOS while it was written): that Xcode 26.3 exports a watch app with cloud signing (FB21322904 was seen on 26.2 only; if 26.3 shows "Automatic signing cannot update bundle identifier … watchkitapp", try `xcode-version: '26.1.1'` in both workflows), that the API key can register the bundle ID, that the generated Info.plist really contains `WKApplication`, the icon passes App Store validation, and the simulator screenshots come out at 422×514.

### App Store screenshots

App Store Connect requires Apple Watch screenshots for the first version that contains the watch app: 1 to 10, PNG or JPEG, no alpha channel, and **one size for all of them** (and in every language). The current sizes are **422×514** (Apple Watch Ultra 3) and **416×496** (Series 10/11 46mm).

1. **Capture.** The `Apple Watch` workflow (`.github/workflows/watch.yml`, also runnable by hand from the Actions tab) builds the app for an Apple Watch Ultra 3 simulator (falling back to a Series 11 or Series 10 46mm one), launches each demo screen (`-demo rounds|hole|entry|money`) and saves `01_WatchUltra_01.png` … `04_WatchUltra_04.png` (`…_Watch46mm_…` on the fallback). The step `Screenshot sizes` runs `ios/App/fastlane/watch_screenshots.py`: it fails unless every file is 422×514 or 416×496 and all are the same size, and it removes any alpha channel. They are uploaded as the workflow artifact `watch-screenshots-N`.
2. **Review and commit.** Download the artifact, look at each screen, and copy the ones to ship into `ios/App/fastlane/screenshots/en-US/` (keep the `NN_WatchUltra_NN.png` names; the order is the file order). Only PNGs in `en-US` are committed and uploaded.
3. **Upload.** On merge to `main`, `.github/workflows/appstore.yml` runs the `ci_screenshots` lane (fastlane `deliver`). deliver needs no special folder for the watch: it files each image by pixel size, 422×514 as `APP_WATCH_ULTRA` and 416×496 as `APP_WATCH_SERIES_10`, next to the iPhone and iPad ones, and copies them to every language of the version in Prepare for Submission. It replaces all screenshots of that version, so the iPhone/iPad files must stay in the folder. `scripts/appstore/product-pages.mjs` only picks `iPhone69`/`iPadPro13` files, so the Custom Product Pages are unaffected.
4. **When.** The App Store task `submit-release` (inputs `build_number`, `app_version`) first runs `product-pages.mjs prepare` (opens or creates the version and attaches the build), then `ci_screenshots` (every committed screenshot, the watch ones included, onto that version), then submits. So the version already holds the watch build when the watch screenshots arrive. A merge to `main` that changes screenshots while no version is open (the last one is live) skips the upload with a notice instead of failing. If Apple still refuses them, add them by hand once: App Store Connect → the version → Previews and Screenshots → Apple Watch.

Don't frame watch screenshots in a device, and the description should mention what the app does on the watch (Apple's rules).
