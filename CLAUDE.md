# MATCH Golf — Claude Code Context

## ⚠️ Documentation Discipline (read before starting any task)

**Before** starting any task in this repo, the assistant MUST:
1. Read this file (`CLAUDE.md`) end-to-end.
2. Read the relevant section(s) for the area being touched (e.g., game logic → `Core Features` + audit history; security/DB → `Production Audit` + `supabase/migrations/`).
3. Skim recent changes in any file it intends to edit so it doesn't undo prior work.

**After** finishing any task, the assistant MUST:
1. Update `CLAUDE.md` to reflect what changed — test baselines, file-size violations, new migrations, new audit entries, feature status.
2. Update any other docs touched by the change (`README.md`, ADRs, etc.).
3. End the response with the literal line:
   `claude md and documentation updated`

Do **not** update the Notion "MATCH — Documentation" site; the user has opted out (the workspace is at its free block limit). `CLAUDE.md` is the record.

If a task does not require any doc change, still print the confirmation line so it's clear the doc check happened.

---

## What This App Is
MATCH Golf is a mobile-first React + Capacitor iOS app for real-time golf scoring with multiplayer support, betting games, voice scoring, and handicap calculations. It targets iOS primarily (with Android support). Users can score rounds, track multiple betting games simultaneously, manage settlements, and play with friends in real-time.

---

## Tech Stack
- **Frontend:** React 18, TypeScript 5.8, Vite 5, React Router 6
- **UI:** TailwindCSS 3, shadcn/ui (Radix primitives), Framer Motion, Lucide icons
- **Backend:** Supabase (PostgreSQL, Auth, Real-time, Edge Functions)
- **Mobile:** Capacitor 6 (iOS + Android)
- **State:** React Query (server state), React Hook Form (forms), custom hooks (domain logic)
- **Payments:** RevenueCat (native iOS in-app purchases)
- **Error tracking:** Sentry
- **Package manager:** Bun
- **Testing:** Vitest (unit), Playwright (e2e + QA), Maestro (native iOS, `.maestro/`)

---

## Project Structure

```
src/
├── pages/          # Route pages (all lazy-loaded)
├── components/
│   ├── golf/       # 50+ golf-specific components
│   ├── friends/    # Friend management
│   ├── groups/     # Golf group management
│   ├── profile/    # Profile components
│   ├── subscription/ # Paywall, feature gating
│   ├── layout/     # AppLayout
│   └── ui/         # shadcn/ui primitives + custom UI
├── hooks/          # 39+ custom hooks (domain logic)
├── lib/
│   ├── games/      # Pure function game calculators (all tested)
│   ├── voiceParser.ts  # Voice scoring NLP
│   ├── offlineDb.ts    # IndexedDB offline storage
│   ├── handicapUtils.ts
│   ├── validation.ts   # Zod schemas
│   └── constants.ts
├── types/          # golf.ts, betting.ts
├── integrations/supabase/  # client.ts + auto-generated types.ts
├── contexts/       # OfflineContext
└── services/       # purchases.ts (RevenueCat)

ios/
├── App/
│   ├── App.xcworkspace     # ← Always open THIS (not .xcodeproj)
│   ├── App/
│   │   ├── Info.plist
│   │   ├── RevenueCatManager.swift
│   │   ├── RevenueCatPlugin.swift
│   │   └── WatchBridgePlugin.swift   # iPhone side of WatchConnectivity
│   ├── MatchWatch/         # Apple Watch app (SwiftUI): App/, Core/ (Swift package, swift test), Tests/
│   └── Podfile
└── fastlane/

supabase/
├── functions/      # Edge functions (delete-account, subscription-webhook, etc.)
└── migrations/     # 18 migration files
```

---

## Routes
```
/                       Home (round list)
/auth                   Sign in/up (public)
/play                   Say-it-and-play round builder (3.1 core workflow)
/new-round              Create round by hand (course → players → games)
/join                   Join by code
/round/:id              Scorecard (main scoring view)
/round/:id/leaderboard  Live leaderboard
/round/:id/complete     Final results + settlements
/profile                User profile + settings
/friends                Friend management
/groups                 Golf groups
/stats                  Player stats
/rounds                 All rounds
/social                 Feed, upcoming, friends (/friends redirects here)
/round/:id/dashboard    Finished round scorecard (from results)
/watch/:roundId         Watch party
/tournament/new         Start a tournament, or add your group with a code
/tournament/:id         Tournament leaderboard across groups
/profile/:id            Public profile
/onboarding             First-run setup
/my-formats/*, /groups/:gid/house-game/*   AI Game Builder (house games, saved formats)
/privacy-policy, /terms-of-service, /support  (public)
```
All routes except `/auth` and legal pages require auth via `<AuthGuard>`.

---

## Core Features

### Betting Games
All game logic lives in `src/lib/games/` as pure functions with extensive tests:
- **Nassau** (27 tests) — front/back/overall with auto-press; full 9-hole support via `holesInRound` param
- **Skins** (24 tests) — individual hole wins, optional carryover; auto-adapts to any hole count including 9
- **Match Play** (31 tests) — 2-player head-to-head, net scoring; team (fourball) matches score best ball, low total (aggregate) or low ball + low total, paid on the match or per hole up (P3.8)
- **Wolf** (58 tests) — 3-4 player rotating wolf, blind wolf, catch-up mechanic on holes 17-18
- **Stableford** (42 tests) — points-based, standard + modified
- **Best Ball** (30 tests) — team format, best score per team per hole
- **Vegas** — 2v2 paired scores, 10+ rule, birdie flip, eagle flip+double, carryover ties (4 players)
- **Nines/5-3-1** — 9 points split per hole: best=5, mid=3, worst=1, ties redistribute (exactly 3 players)
- **Defender** — rotating 1-vs-field: defend wins +3, ties +1, attackers win +1/+2 each (3-4 players)
- **Sixes/Round Robin** — 3 six-hole segments with rotating 2v2 partners, best ball per team (exactly 4 players)
- **Quota/Chicago** (22 tests) — target-based with correct point table (birdie=4, eagle=8, par=2, bogey=1)
- **Rabbit** — chase the rabbit with optional "set free" mechanic
- **Prop Bets** — CTP, greenie, sandie, barkie, snake, custom bets
- **Settlement** (18 tests) — aggregates money owed across all games including new game types

### Voice Scoring
- `src/lib/voiceParser.ts` — 114 tests, pure NLP (no ML/server calls)
- Fuzzy name matching (Levenshtein < 2), nickname support
- Golf terms: "birdie" = par-1, "bogey" = par+1, "eagle" = par-2
- Phonetic variations: "tree"=3, "ate"=8, "fore"=4, "won"=1, "to"=2
- Returns confidence (high/medium/low) → `VoiceConfirmationModal`
- Audio goes through the `speech-to-text` edge function (Deepgram, OpenAI fallback) via `lib/speechProvider.ts`, so voice scoring needs a connection. (Older notes said Web Speech API and a phonetic table: both out of date; `lib/phoneticMatch.ts` is not wired in.)

### Real-time Sync
- `useSupabaseRound` hook subscribes to Postgres changes on `scores`, `players`, `rounds`
- Optimistic UI update → Supabase write in background → real-time confirms or rolls back

### Offline Support
- IndexedDB (`src/lib/offlineDb.ts`) stores pending scores
- Offline queue syncs on reconnect
- **App-wide replay (wave 14, last Capacitor build before native):** `useOfflineSync` replays the whole IndexedDB queue (every round) on launch, on resume/visible tab/online (`useOnResume`) and when the count changes, through `lib/scoreQueueReplay.ts` (`replayScoreQueue`, `classifyFailure`, `singleFlight`; 6 tests). Same rules as native `scoreQueue.ts`: retry network/401/408/429/5xx (stop until next trigger), drop 23xxx/22xxx/other 4xx with `logger.error`, 42501 dropped only when signed in; latest per hole; never two replays at once (a trigger mid-replay reruns once).
- `OfflineContext` tracks network status (`isOnline`, `pendingCount`, `isSyncing`)
- `OfflineBanner` (`src/components/ui/OfflineBanner.tsx`) — fixed top banner with Framer Motion slide-in; shows "No connection · X scores queued" when offline, "Back online · Syncing…" on reconnect, auto-dismisses after sync

### Handicap
- `src/lib/handicapUtils.ts`
- Formula: `playingHandicap = handicapIndex × (slope / 113) × (holes / 18)`
- Supports `auto` (from Supabase course data) and `manual` modes

---

## Authentication
- **Apple Sign-In** (native iOS) — `@capacitor-community/apple-sign-in` + Supabase `signInWithIdToken()`
- **Email/Password** — Supabase Auth
- Custom patch applied: `patches/@capacitor-community+apple-sign-in+6.0.0.patch` (fixes iPad presentation)
- Rate limited: 10 attempts / 15 min (`src/lib/rateLimiter.ts`)
- `useAuth()` hook manages all auth state

---

## Key Supabase Tables
```
profiles          — user profiles (extends auth.users)
rounds            — golf rounds (games stored as JSONB array)
players           — participants in a round
scores            — individual hole scores
presses           — Nassau auto-presses
prop_bets         — side bets
bet_settlements   — money owed between players
friendships       — friend requests/accepted
golf_groups       — golf groups
group_members     — group membership
round_spectators  — read-only round viewers
round_shares      — result sharing tracking
```

RLS policies use helper functions: `is_round_participant()`, `is_scorekeeper()`, `is_round_creator()`

---

## Native iOS
- **Bundle ID:** `dev.matchgolf.app`
- **Min iOS:** 15.0
- **RevenueCat API key:** hardcoded in Xcode build settings (`REVENUECAT_API_KEY = appl_xWFDfdKOsXHuszaTSfFxLzPiJGt`)
- **Subscriptions:** Monthly ($3.99), Yearly ($24.99), entitlement: `"Pro"`
- **Permissions required:** Camera (QR), Contacts, Microphone, Speech Recognition

CocoaPods dependencies: Capacitor, Apple Sign-In, Contacts, Keep Awake, App, Haptics, SplashScreen, StatusBar, RevenueCat (~5.0)

---

## Environment Variables
```env
# Required
VITE_SUPABASE_PROJECT_ID=puqgbsxabcyxrbwwoznn
VITE_SUPABASE_PUBLISHABLE_KEY=eyJ...
VITE_SUPABASE_URL=https://puqgbsxabcyxrbwwoznn.supabase.co

# Optional (production only)
VITE_SENTRY_DSN=
SENTRY_AUTH_TOKEN=    # build-time only (no VITE_ prefix)
SENTRY_ORG=
SENTRY_PROJECT=

# Set via Supabase CLI secrets, not .env
REVENUECAT_WEBHOOK_AUTH=

# Set in Xcode build settings, not .env
REVENUECAT_API_KEY=
```

---

## Dev Commands
```bash
bun install           # Install JS deps
bun run dev           # Start dev server
bun run build         # Production build
bun test              # Run unit tests (Vitest)
npx cap sync ios      # Sync web build to iOS
npx cap open ios      # Open in Xcode
```

**iOS build:** Always open `ios/App/App.xcworkspace` (not `.xcodeproj`).

After installing Xcode, run:
```bash
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
```

---

## Code Conventions
- `cn()` for conditional Tailwind classes (clsx + tailwind-merge)
- Hooks always prefixed with `use`
- Game calculators are pure functions — no side effects, always return results
- Tests co-located with source: `feature.ts` + `feature.test.ts`
- Never throw from hooks/utilities — return `{ success, error }` objects
- Toast notifications for user-facing errors, Sentry for production logging
- All pages are `React.lazy()` loaded with `<PageSkeleton>` Suspense fallbacks
- Zod schemas in `src/lib/validation.ts` for all user input
- Logger: `src/lib/logger.ts` (wraps console + Sentry)

---

## Key Architecture Decisions
| Decision | Why |
|----------|-----|
| Capacitor over React Native | Share web codebase, easier Supabase integration |
| Supabase over Firebase | PostgreSQL power, real-time, edge functions |
| Pure function game logic | 100% testable, deterministic |
| Voice parser (no ML) | Fast, deterministic, no server calls |
| Games as JSONB array in rounds | Flexible schema, easy to add new games |
| Optimistic updates + real-time | Instant UI feedback with eventual consistency |
| Patch-package for Apple Sign-In | Only fix for iPad presentation without forking |
| React Query not Redux | Simpler for API data, built-in sync + caching |

---

## Supabase Project
- **Project ID:** `puqgbsxabcyxrbwwoznn`
- **URL:** `https://puqgbsxabcyxrbwwoznn.supabase.co`
- **Edge functions:** delete-account, subscription-webhook, sync-subscription, send-push, parse-house-game, plan-round (v9: 3.3 prompt, effort medium), plan-round-eval (v11, eval only, token-locked, own key `ANTHROPIC_EVAL_API_KEY`), site-game-builder (v1, website demo), golf-course-lookup, redeem-promo, sentry-webhook, speech-to-text, weekly-recap, watch-api (v2, Apple Watch, deployed 2026-12-10, P3.26)
- **Migrations:** 49 files in `supabase/migrations/`
- **Edge functions:** delete-account, send-push, subscription-webhook, sync-subscription, parse-house-game, golf-course-lookup

## Test Baseline
**1760 pass, 0 fail** (1757 unit + 3 page tests), plus 36 Swift tests for the watch core (`cd ios/App/MatchWatch && swift test`). All tests pass. Run with `bun test`. CI splits into two invocations:
- `bun test src/hooks src/lib src/engine src/components` (1757 tests)
- `bun test src/pages` (3 tests — page smoke tests)

**Why split:** module mocks (`vi.mock` and bun's `mock.module`) leak into downstream files when bun's CI scheduler reuses workers. Running pages in their own `bun test` invocation gives them a fresh process and keeps hook/lib tests pristine. Page-test factories must include every named export the page tree imports at module load (e.g., `TIER_LIMITS` from `useSubscription` is read by `PlayersStep`).

Test infrastructure notes:
- `bunfig.toml` preloads `src/test/setup.ts` which polyfills jsdom, localStorage, sessionStorage, and indexedDB for all test files
- `useVoiceScoring.test.ts` uses `vi.spyOn` (not `vi.mock`) for voiceParser to avoid mock contamination across files under bun's test runner
- `vi.mocked()` is not available in bun's vitest shim — use type casts `(fn as ReturnType<typeof vi.fn>)` instead

---

## Audit Fix History (2026-03-31)
Full audit performed and all critical/high/medium/low bugs fixed across:
- `settlement.ts` — rounding fix (C-2), Wolf 3-5 player support (C-3), prop bet guard (M-3), ledger decrement guard (M-4), `toFixed(2)` cents display (M-8)
- `skins.ts` — per-player contribution uses scored holes not round holes (C-4), carryover logic deduplication (M-7)
- `nassau.ts` — safe `players.find()` with null guard instead of non-null assertion (C-5), auto-press blocked on last hole (M-2)
- `stableford.ts` — `formatStablefordPoints` three distinct branches: `+N pts` / `0 pts` / `-N pts` (H-1), `holesScored` filters through valid hole refs (H-4)
- `wolf.ts` — accumulate whole points, divide by 3 once at end to eliminate float drift (H-5)
- `handicapUtils.ts` — null/undefined type guard (L-1), empty `holeInfo` infinite loop guard (L-7), 9-hole approximation comment (L-8)
- `useCreateSupabaseRound.ts` — delete-on-failure cleanup pattern for atomicity (H-3), explicit error check before ghost score generation (M-5)
- `useAuth.tsx` — per-device rate limit key using `navigator.userAgent|screen.width|screen.height` (M-1)
- `Home.tsx` — stable React key for game tags (L-2), console.error in spectator catch (L-5)
- New tests added: settlement rounding, Wolf multi-player, skins per-player contribution, nassau/wolf edge cases (20 new tests, all pass)
- Test baseline after audit + voice fix: **661 pass, 0 fail** (661 total)

## Scoring Correctness Audit (2026-04-06)
Full scoring audit against golf betting reference document. Fixes + new games:
- `quota.ts` — replaced Stableford points with correct Quota table (birdie=4, eagle=8, par=2, bogey=1)
- `vegas.ts` — complete rewrite: 10+ rule (high digit first), unconditional birdie flip, eagle flip+2x, carryover ties
- `handicapUtils.ts` — plus handicap (negative HI) now distributes penalty strokes from easiest holes (SI 18 down)
- `wolf.ts` — 3-player support, catch-up mechanic on holes 17-18 (lowest-point player becomes wolf)
- `rabbit.ts` — added "set free" mechanic toggle (`directTransfer` param)
- New calculators: `nines.ts` (5-3-1), `defender.ts` (1-vs-field), `sixes.ts` (round robin 2v2)
- New UI sections: `VegasSection`, `NinesSection`, `DefenderSection`, `SixesSection`
- `FormatStep.tsx` — player count validation: Vegas/Sixes (4), Nines (3), Defender/Wolf (3-4)
- `GamesSection.tsx`, `moneyTracker.ts`, `settlement.ts`, `useGameResults.ts` — wired all new games
- `houseGame.ts` — integrated Nines/Defender/Sixes into house game engine, removed from stubs
- `HouseGameEngine.ts` — removed stub warnings for Vegas/Rabbit/Quota/Defender/Sixes/Nines
- `primitives.ts` — added `format_nines`, set implemented=true for all new/fixed games
- Wolf tests updated for 3-player, Quota tests updated for correct point table
- Test baseline after scoring audit: **865 pass, 0 fail** (865 total)

---

## Production Audit (2026-04-27, Phase P0)
Phase 0 (ship-blockers) complete:
- **Failing test fixed:** `useGroups.test.ts:545` — mock for `group_members` was missing `.select().eq()` shape used by `updateMembers` to snapshot existing members. Now 1140/1140 pass across 44 files.
- **CI workflow added + verified green:** `.github/workflows/ci.yml` runs `bunx eslint src` (max 50 warnings), `bun test` (1140), and `bun run build:dev` on PRs and main pushes. Secret `VITE_SUPABASE_PUBLISHABLE_KEY` is configured. First successful run on commit `f36a55c` (~38s end-to-end).
  - `src/test/setup.ts` mirrors `process.env.VITE_*` onto `import.meta.env` for runners that don't auto-load `.env`, and uses `bun:test` `mock.module()` to stub `@capacitor/core` + `@capacitor/app` so the CJS plugin registration in `@capacitor/app/dist/plugin.cjs.js` doesn't crash on Linux runners.
- **RLS gaps closed:** `supabase/migrations/20260427000000_lock_down_rls_gaps.sql`
  - Dropped `promo_codes "Anyone can read"` policy — was leaking unredeemed codes (edge fn uses service-role anyway).
  - `get_season_leaderboard` and `get_head_to_head` now pin `viewer_id` to `auth.uid()` server-side. Previously any authenticated user could query another user's standings by passing a different uuid.
  - **Migration applied to production** on 2026-04-27 via Supabase MCP (`apply_migration` name `lock_down_rls_gaps`). `supabase db push` will be a no-op since the local file matches the applied state.

Phase P1 (robustness) complete:
- **Lint error fixed:** `remotion/LaunchVideoV2.tsx:139` — replaced `as any` with proper `React.CSSProperties['textAlign']` cast. Repo lint: 0 errors, 19 warnings.
- **Per-route ErrorBoundary added:** `src/components/RouteErrorBoundary.tsx` wraps the entire `<Routes>` block in `App.tsx`. Auto-resets when `useLocation().pathname` changes, so navigating away from a crashed page recovers without an app reload. Reports route name to Sentry breadcrumbs. Root `ErrorBoundary` is still the catch-all.
- **4 critical useEffect deps reviewed:**
  - `Auth.tsx:114` — intentional mount-only (videoRefs array identity changes each render); `eslint-disable-next-line` with intent comment.
  - `JoinRound.tsx:29` — intentional one-shot auto-join; same treatment.
  - `Social.tsx:153` — **real bug fixed**: added `atFriendLimit` to deps. Previously the deep-link friend-add path could bypass the paywall if the user crossed the friend limit between mount and the 500ms `setTimeout`.
  - `HouseGameConfirm.tsx:29` — wrapped `parsedPrimitives` in `useMemo` so identity is stable across renders (was invalidating downstream `configWarnings` memo every render).

Phase P2.1 (Supabase advisor hardening) complete:
- Migration `20260427100000_advisor_security_hardening` (applied to prod):
  - Dropped `Anyone can view avatars` SELECT policy on `storage.objects` so the public bucket no longer allows file enumeration. `getPublicUrl`/uploads still work.
  - Pinned `auth.uid()` in 4 client-called RPCs that took a viewer_id parameter: `get_round_reactions`, `get_social_feed_rounds`, `get_upcoming_rounds`, `is_friend_of_any_player`. Callers can now only query their own scope.
  - Membership-gated 3 watch-party RPCs (`get_watch_party_messages`, `get_watch_party_recipients`, `get_watch_party_stats`) — caller must be a player or watch-party member.
  - Added `SET search_path = public` to 9 trigger/utility functions (8 in main migration + `has_round_access` in followup).
- Advisor count: 66 → 57 WARN (9 fixed). Remaining 57 documented below.

Open items (Phase P2+):
- **Supabase security advisors** (now documented in `docs/supabase-advisors.md`):
  - 54x SECURITY DEFINER predicate functions internally use `auth.uid()` (migrations 20260427100000 + 20260428000000 + 20260518000000) — advisor still flags them but they're not exploitable.
  - 1x leaked-password protection — Supabase dashboard toggle (Auth → Settings → Auth Providers → Email).
  - 1x extension `pg_net` in public schema — cosmetic, low risk.
  - 2x INFO: `promo_codes` + `push_rate_limits` have RLS enabled with no policies (intentional deny-all; service role bypasses).
- File-size violators (>500 lines): `Scorecard.tsx` 732 (was 1123), `RoundComplete.tsx` 639 (was 976), `Profile.tsx` 709 (was 831), `Stats.tsx` 520 (was 833), `Home.tsx` 509 (was 699). Many P2.x splits already shipped — see phases below.
- Component/page test coverage is bootstrapping — Scorecard + NewRound have early-return smoke tests; rest of pages still untested.
- 14 lint warnings (all `react-refresh/only-export-components` HMR cosmetic, no functional impact).
- 19 lingering `useEffect` dep warnings (non-critical paths — review opportunistically).
- **Untracked working-tree decisions still pending**: `remotion/` (marketing video code in limbo), `brand/`, `Match Golf Documentation/`, `content/`, `public/audio/`, `public/screens/`, `out/` (rendered video output, NOT a build artifact). User must decide commit-or-gitignore for each.
- **29 historical RC webhook deliveries** in the dashboard still show Failure. Resend in the RC dashboard to backfill any test transactions / renewal events (David's INITIAL_PURCHASE on 2026-05-15 already resent and recovered).
- **PostHog free tier caps**: 2 alerts max + no scheduled subscriptions. Exception-anomaly alert and weekly Slack digest both blocked by paywall (dashboard itself exists at PostHog dashboard 1597463).

Phase P2.11 (subscription observability) — 2026-05-18:
- **First paying user identified:** David Hooper (auth user `ade8435c-233a-4c33-bdd7-eee2d29e443f`, Apple relay `gskvthf467@privaterelay.appleid.com`). Signed up 2026-05-15 12:54 UTC, fired `subscription_started` 14 min later at 13:08 UTC after `response.success === true` from RevenueCat. Profile still shows `subscription_tier: free` because the Supabase write path is broken at two points (see below).
- **Root cause of subscription pipeline outage:** `subscription-webhook` was deployed with Supabase's default `verify_jwt = true`. RevenueCat sends `Authorization: Bearer <REVENUECAT_WEBHOOK_AUTH>` (a random shared secret, not a Supabase JWT), so Supabase's API gateway rejected every webhook with 401 *before the function code ran* — that's why edge function logs were empty and `subscription_transactions` was empty across all time. Every RC webhook delivery since 2026-02-26 (~30 deliveries) shows Failure in the RC dashboard for the same reason. Fixed in `supabase/config.toml` by adding `[functions.subscription-webhook] verify_jwt = false`. The function still validates the `REVENUECAT_WEBHOOK_AUTH` bearer at line 300, so disabling the platform-level JWT check does not weaken auth. **Requires `supabase functions deploy subscription-webhook` to take effect in prod.** After deploy, retry the failed deliveries from the RC dashboard (or wait for the next renewal) to auto-recover David's row via the webhook's `INITIAL_PURCHASE` upsert path.
- **Silent failure in `syncSubscriptionToSupabase`** (`src/services/purchases.ts`): previously all three failure paths used `logger.warn`, which does not report to Sentry unless `report: true` is passed (see `src/lib/logger.ts:53-60`). All three branches now use `logger.error`, which auto-reports in production. Call site in `purchasePackage` now escalates to `logger.error` when `response.success === true` but `synced === false` (Apple charged, Supabase didn't record).
- Pending: (1) recover David's `subscriptions` row once `original_transaction_id`/`product_id`/`expires_at` are pulled from the RevenueCat dashboard, (2) verify and re-configure the RevenueCat webhook endpoint + auth header.
- **Resolved 2026-05-18 (later same day):** David's row recovered with full RC data via webhook retry. `subscriptions.product_id=dev.matchgolf.pro_annual`, `original_transaction_id=200003362012807`, `expires_at=2027-05-15 13:08:33+00`. First `subscription_transactions` row in DB ever. Pipeline fully functional going forward.

Phase P2.12 (cleanup sweep + analytics) — 2026-05-18:
- **Sentry webhook unblocked**: same JWT-gateway bug as `subscription-webhook`. Added `[functions.sentry-webhook] verify_jwt = false` to `supabase/config.toml`, redeployed via MCP (v9). `redeem-promo` audited and intentionally left as `verify_jwt = true` (uses Supabase `auth.getUser()`). Smoke-tested both with bogus bearer.
- **Security migration `20260518000000_close_remaining_advisor_gaps`** (applied to prod): closed 2 real exploits found by the audit — `handle_new_user()` and `check_push_rate_limit(p_user_id, ...)` are now revoked from `anon`, `authenticated`, `PUBLIC`. `get_social_feed_round_ids(viewer_id)` rewritten to pin `auth.uid()` internally (matches sibling `get_social_feed_rounds` from migration `20260427100000`). 3 lower-priority items (`is_round_complete`, `lookup_round_by_join_code` — intentional, `get_social_feed_round_ids` variant) are documented in `docs/supabase-advisors.md`.
- **`.gitignore` hygiene**: 4 entries added (`.claude-flow/`, `.agents/`, `.playwright-mcp/`, `ios/App/.claude-flow/`). 67 untracked files → ~50 (the remaining ~50 are marketing/asset directories pending user decision).
- **iOS CI added**: new GHA job `ios-sync-check` on `macos-latest` (~25 min, Pods cached by Podfile.lock hash). Runs `bun install` + `bun run build` + `bunx cap sync ios` + `pod install`. Catches Capacitor/CocoaPods drift before App Store submission.
- **Three file splits** (P2.x continuation):
  - `formatStepSections.tsx` 785 → 12 (barrel) + 10 files under `src/components/golf/formatSections/`.
  - `GroupLedgerView.tsx` 716 → 391 + 6 files under `src/components/groups/ledger/`.
  - `houseGame/primitives.ts` 742 → 48 (barrel) + 8 files under `src/lib/houseGame/primitives/`.
- **PostHog ↔ Slack** (Match Golf workspace, integration id 172350):
  - Layer 1 (real-time → `#match-events`, channel `C0B4H4G6EM7`): 4 destinations on `subscription_started` / `user_signed_up` / `subscription_restored` / `Application installed`.
  - Layer 2 (alerts → `#match-alerts`, channel `C0B4BT8UR7F`): insights `SYo55j3o` + `Me67c7Jz` paired with alerts that fire when value < 1 on the trailing 7d / 24h windows. Internal destinations route firing events. **3rd alert (exception anomaly) blocked by 2-alert free-tier cap** — use Sentry → Slack instead for error spikes.
  - Layer 3 (weekly digest → `#match-weekly`, channel `C0B4D7AL8QN`): dashboard 1597463 ("MATCH Golf — Weekly Health") with 5 tiles (signups, paying customers, rounds completed, DAU, exceptions). **Scheduled subscription blocked by free-tier paywall** — dashboard is built and pinned-ready, user has to either upgrade PostHog or wire a Supabase cron → PostHog query → Slack webhook as a workaround.

Phase P2.13 (friend search — every user has a searchable name) — 2026-05-18:
- **Symptom:** paying user David Hooper (and 8 others) could not be found in the "by name" friend search. Root cause: Apple Sign-In delivers the user's name in the native credential, **not** in the identity-token JWT. `handle_new_user()` fires on the `auth.users` INSERT during `signInWithIdToken()` — before the name is available — so `profiles.full_name` was created `NULL`. The app then calls `supabase.auth.updateUser()` which writes the name into `auth.users` metadata, but nothing propagated it to `public.profiles`. `searchByName` runs `full_name ILIKE '%q%'`, which never matches `NULL`. 9 of 58 profiles (all Apple sign-ins) were affected.
- **Migration `20260518100000_sync_user_name_to_profile`** (applied to prod): (1) backfilled all 9 null `profiles.full_name` from `auth.users.raw_user_meta_data->>'full_name'` (all 9 had a name stranded in metadata); (2) `handle_new_user()` now trims the name and normalises empty→NULL on INSERT; (3) new `sync_user_name_to_profile()` + `on_auth_user_updated_sync_name` trigger — `AFTER UPDATE ON auth.users` (guarded by `WHEN old.raw_user_meta_data IS DISTINCT FROM new.raw_user_meta_data`) copies the metadata name into `profiles.full_name` whenever the profile name is still empty. This auto-catches the post-sign-in `updateUser()` call. Only fills NULL/empty, so a user's manual profile edit is never clobbered. The new trigger function is `REVOKE`d from `anon/authenticated/public` (CVE hygiene; PG doesn't check EXECUTE on trigger functions so the trigger still fires).
- **`src/hooks/useAuth.tsx`** — `signInWithAppleAuth` now writes the Apple name directly to `profiles` (`.update({ full_name }).eq('id', …).is('full_name', null)`) in addition to `updateUser()`, so the name is searchable immediately without waiting on the trigger.
- **`src/pages/Onboarding.tsx`** — added a required "What's your name?" step as **step 1 of 6** (was 5 steps). Pre-filled from the existing profile; `validatePlayerName` enforced; Continue disabled + Skip hidden when empty. Guarantees users whose name Apple never returned (e.g. re-install) still get one. Step counter is now dynamic (`Step {n} of {STEPS.length}`).
- Test baseline unchanged: **1204 pass + 3 page tests**. Build + lint clean.

Phase P2.13b (profile contact-field normalization — search reliability) — 2026-05-18:
- **Audit of the onboarding → profiles → friend-search pipeline.** Current data was clean (0 uppercase emails, 0 untrimmed names, all 5 stored phones digit-only) but the pipeline had **latent** bugs that would corrupt search the moment a user entered a formatted phone or mixed-case email:
  - Phone was stored as typed. `searchByName`/`sendFriendRequestByPhone` strip formatting to digits for the query — so a phone stored `(555) 123-4567` would never match an `ILIKE %5551234567%`.
  - `sendFriendRequestByEmail` uses exact match (`.eq`); a mixed-case stored email would miss a lowercased query.
  - `searchByName`/`searchByCode` did not trim the input query — a search with stray spaces failed the `ILIKE`/`.eq`.
- **Migration `20260518110000_normalize_profile_contact_fields`** (applied to prod): new `normalize_profile_fields()` + `normalize_profile_fields_trigger` (`BEFORE INSERT OR UPDATE ON public.profiles`) canonicalises every write regardless of caller — `full_name` trimmed, `email` lowercased+trimmed, `phone` reduced to digits only (empty→NULL). Existing rows backfilled. Verified live: writing `(515) 249-6053` / `GsKvThF467@PrivateRelay.AppleID.com` stored as `5152496053` / `gskvthf467@privaterelay.appleid.com`. Function `REVOKE`d from `anon/authenticated/public`.
- **App-side** (single canonical form, matches the trigger): new `normalizePhone()` helper in `src/lib/validation.ts` (digits only). `useFriends.ts` — `searchByName`/`searchByCode` now trim the query; all phone normalization routed through `normalizePhone`. `Profile.tsx` — `canonicalPhone` uses `normalizePhone` so autosave change-detection settles (no infinite save loop now that the DB stores digits-only). `Onboarding.tsx` — phone normalized to digits before save. `useProfile.ts` — `updateProfile` now syncs local state from the DB-returned row (`.select().single()`) so server-side normalization is reflected without a refetch.
- **RLS note:** the `profiles` SELECT policy `Authenticated users can view any profile for discovery` (`auth.uid() IS NOT NULL`) makes every profile searchable to any authenticated user — search is not RLS-gated. The narrower `Users can search profiles` policy is effectively superseded by it. Intentional for friend discovery; flagged here for awareness.
- **Not done (product decision):** onboarding still does not collect a discovery email — Apple users keep their `@privaterelay.appleid.com` address until they set a real one in Profile. They remain findable by name, friend code, and phone.
- Test baseline unchanged: **1204 pass + 3 page tests**. Build + lint clean.

Phase P2.3 (Scorecard split) — multi-wave:
- Extracted `sendRoundCompletionNotifications` (73 lines) → `src/lib/roundCompletionNotifier.ts`.
- Extracted `fireScoreSideEffects` (47 lines) → `src/lib/scoreSideEffects.ts` (hole-in-one / eagle / score-entered-for-you push notifications).
- Extracted Nassau auto-press effect (53 lines) → `src/hooks/useNassauAutoPress.ts`.
- Extracted house-game birdie-press effect (32 lines) → `src/hooks/useBirdiePress.ts`.
- Extracted loading + "round not found" UI (~80 lines) → `src/components/golf/ScorecardEmptyStates.tsx` exporting `<ScorecardLoading />` and `<ScorecardNotFound />`.
- Extracted `handleFinishRound` + `handleFinishWithWinner` (~28 lines) → `src/hooks/useFinishRound.ts`.
- Result: `Scorecard.tsx` 1123 → 844 lines (−25%). Still over the 500-line target. P2.3 queued: remaining handler hooks (`handleSaveScore`, `handleQuickScore`, `handleScoreSelect`, `handlePickup`) + render-subtree extractions (header bar / banner stack / hole nav).

Phase P2.10 (Home split) — first wave:
- Extracted 3 sub-components from inline definitions → `src/components/home/HomeRoundCard.tsx`:
  - `HomeRoundCard` (was `B_RoundCard`, ~163 lines): the dual-mode round card (dark for live with progress bar / white for completed) with delete button + Solo pill.
  - `HomeSectionLabel`, `NapkinMark`: small layout primitives.
- Result: `Home.tsx` 699 → 509 lines (−27%, just 9 over target). Remaining body is page-level data wiring + a long render tree.

Phase P2.9 (Profile split) — first wave:
- Extracted 4 layout primitives (`RowLabel`, `Row`, `SectionLabel`, `Card`) → `src/components/profile/ProfileRowPrimitives.tsx`. Reusable across any future settings-style screen.
- Extracted notifications section (~88 lines) → `src/components/profile/NotificationSettings.tsx`. Native-only (returns null on web). Owns toggle row UX; parent owns persistent state.
- Result: `Profile.tsx` 831 → 709 lines (−15%).

Phase P2.8 (Stats split) — first wave:
- Extracted 3 animation primitives (`CountUp`, `RingProgress`, `StatBar` ~95 lines) → `src/components/stats/StatsAnimations.tsx`. Reusable across the stats page and any future stat surfaces.
- Extracted `fetchStats` (~205 lines of supabase aggregation) → `src/lib/computeUserStats.ts`. Pure async helper that takes `(userId, supabaseClient)` and returns a typed `GolfStats`. Caller owns loading state and error UI. The `GolfStats` + `ScoreDistribution` types now live in the lib (re-imported as a type-only import from the page).
- Result: `Stats.tsx` 833 → 520 lines (−38%). Just over the 500-line target; the remaining body is mostly the JSX render tree, broken further only by extracting visual sections.

Phase P2.1b (predicate hardening) complete:
- Migration `20260428000000_pin_auth_uid_in_predicates` (applied to prod): 13 SECURITY DEFINER predicate functions now ignore their `_user_id` parameter and use `auth.uid()` internally. RLS policies still pass `auth.uid()` through the param so behavior inside policies is unchanged. Functions: `is_round_owner`, `is_round_participant`, `has_round_access`, `can_edit_round`, `is_round_creator`, `is_scorekeeper`, `is_group_owner`, `is_group_member`, `is_watch_party_member`, `is_pro_user`, `are_friends` (caller must be one of the two parties), `get_friend_count`, `get_group_count`.
- The advisor still flags these because it does a static check (SECURITY DEFINER + REST-callable). The actual exploitability is closed. Verified: calling each predicate from an admin/null-auth context returns `false`/`0` for unrelated ids.

Phase P2.7 (RoundComplete split) — multi-wave:
- Extracted big-settlement notification effect (~42 lines) → `src/hooks/useBigSettlementNotifier.ts`. One-shot push when any profiled player crosses ±$threshold for the round; only the scorekeeper triggers it. Threshold defaults to $20 and is now configurable.
- Extracted house-game share text builder (~25 lines) → `src/lib/shareHouseGameText.ts` (pure, 8 unit tests). Matches existing string format including the `$-N` quirk (preserves the `$` before negatives by design — documented in tests).
- **P2.7b sweep:** Extracted derived state into two hooks in `src/hooks/useRoundCompleteState.ts`:
  - `useRoundCompletePlayers({ round, rawPlayers, rawScores, useNetScoring })` returns `playersWithScores`, `strokesPerHoleMap`, `matchPlayResult`, `sortedPlayers`, `winner`, `hasTie`, `ghostPlayerIds`. Has no game-results dependency so it runs before `useGameResults`.
  - `useRoundCompleteSettlements({ round, rawPlayers, rawScores, playersWithScores, matchPlayResult, ghostPlayerIds, gameResults, propBets })` returns `settlements`, `ghostPotEntries`, `ghostPotAmount`, `nonGhostSettlements`, `houseGameConfig`, `houseGameSettlements`, `isRainShortened`, `wonJunkBets`, `junkSummary`. Runs after `useGameResults`.
- Extracted "Add to Group Tab" handler + state (~55 lines) → `src/hooks/useAddToTab.ts`. Owns `addingToTab`, `addedToGroupId`, `showGroupPicker`, and the `handleAddToTab(groupId)` handler that builds per-player ledger entries from settlements, calls `syncRoundToLedger`, and pushes to profiles that owe money.
- Extracted image/text share handlers (~52 lines) → `src/hooks/useRoundShareHandlers.ts`. Owns `isSharing`, `shareMode`, and the `handleShareImage`/`handleShareText` handlers (image falls back to text on failure).
- Result: `RoundComplete.tsx` 931 → 639 lines (−31%). Still over 500-line target; remaining mass is the JSX render tree (Ghost Pot card, House Game settlement card, Custom Rules section, Junk Bets section, Add to Group Tab modal stack — ~250 lines combined). Each is a candidate for a `src/components/golf/*` extraction in a follow-up wave.

Phase P2.6 (NewRound split) — multi-wave:
- Extracted format-active sync effect (~37 lines) → `src/hooks/useFormatActiveSync.ts`. When a saved format becomes active the hook saves all 11 toggle values, disables them, and restores them on deselect.
- Extracted `games[]` array construction (~128 lines) → `src/lib/buildGamesFromToggles.ts`. Pure function with a typed input surface and a `(generateId)` injection seam for testability. Encapsulates all the player-count gates and the house-game/personal-format inclusion rules. **20 unit tests** cover every gate and ordering rule.
- Extracted solo-round flow (~41 lines) → `src/lib/createSoloRound.ts`. Pure async helper returning a discriminated `{ ok, ...}` outcome. Page owns isCreating + toast presentation.
- Extracted API course selection flow (~80 lines: 5 useStates + 3 handlers + finalize helper) → `src/hooks/useApiCourseSelection.ts`. Encapsulates the search → tee dialog → finalize sequence; page reads exposed state for prop wiring.
- Result: `NewRound.tsx` 1100 → 892 lines (−19%).

Phase P2.5 (FormatStep split) complete:
- Extracted saved-formats picker UI (~150 lines) → `src/components/golf/SavedFormatsPicker.tsx`.
- Lifted shared style constants (`gameCardBase`, `gameCardSelected`, `iconBoxClass`, `iconClass`, `springTransition`, `sectionLabel`) to `src/components/golf/formatStepStyles.ts`.
- Extracted Match Play section (~145 lines) → `src/components/golf/MatchPlaySection.tsx`.
- **P2.5b sweep:** Extracted all 8 remaining game-toggle sections (Skins, Nassau, Stableford, Best Ball, Wolf, Vegas, Nines, Defender, Sixes) plus the shared `<ProLabel>` component → single barrel file `src/components/golf/formatStepSections.tsx`. Each section is a typed component that accepts only the state + handlers it needs and an `onProFeatureBlock(label)` callback so the parent owns paywall presentation.
- **Result: `FormatStep.tsx` 1224 → 365 lines (−70%, now under the 500-line target).** Only Stroke Play (~22 lines, trivial) remains inline alongside section orchestration and the `PaywallModal`.

Phase P2.4 (page smoke tests) — partial / rolled back:
- Page tests for Scorecard + NewRound were authored but reverted because `vi.mock`-style hook stubs leaked into downstream test files in CI's shared-worker model (broke 75+ unrelated tests). Approach to revisit: dynamic `await import` + `mock.module` per-test to keep mocks scoped, or run page tests as a separate `bun test` invocation.
- **Test-infra improvements retained** in `src/test/setup.ts`:
  - Idempotent `customElements.define` stub (number-flow registers a custom element at import time).
  - `mock.module()` stubs for `@capacitor/core`, `@capacitor/app`, `@capacitor/status-bar`, `@capacitor/haptics`, `@capacitor/push-notifications`, `@capacitor/splash-screen`, `@capacitor-community/keep-awake`, `@capacitor-community/apple-sign-in`, `@capacitor-community/contacts`. Required because `@capacitor/*/dist/plugin.cjs.js` calls `require('@capacitor/core').registerPlugin(...)` at module init, which `vi.mock`'s ESM-only interception cannot stub on Linux.
  - `import.meta.env` mirroring from `process.env` so `import.meta.env.VITE_*` resolves in the test runner where bun does not auto-load `.env` (e.g., CI).
Phase P2.2 + P2.2b (bundle profiling + on-demand QR) complete:
- Added `vendor-sentry` (262 kB), `vendor-posthog` (184 kB), `vendor-capacitor` (12 kB) to `manualChunks` in `vite.config.ts`. Removed `vendor-qr` grouping.
- `QRCodeScanner.tsx` switched to dynamic `await import('html5-qrcode')` inside the effect — `Html5Qrcode` is type-only at the module level. Result: 334 kB QR library now ships in its own lazy chunk loaded only when the scanner opens.
- Result: **main `index.js` 515 kB → 58.7 kB (−89%)**, gzip 170 kB → 19.5 kB. JoinRound chunk dropped from 88 kB → 4 kB. Initial app load no longer pays for QR scanning, error tracking SDK, analytics SDK, or Capacitor wrappers up front; each is a separate parallel-cacheable chunk.
- **GitHub secret `VITE_SUPABASE_PUBLISHABLE_KEY`** still needs to be added to the repo's Actions secrets so CI builds succeed. (Repo Settings → Secrets and variables → Actions → New repository secret.) The publishable key is the same anon key used in `.env`.

---

Phase P3.1 (v2.5 polish, in progress) — 2026-11-21:
- `index.html` CSP `connect-src` now allows `https://us-assets.i.posthog.com` — PostHog's remote config fetch was being blocked on every page load.
- New `src/lib/houseGame/suggestFormatName.ts` (7 tests): AI Game Builder confirm screen pre-fills a name built from the detected formats (e.g. `$5 Nassau + Presses`) instead of a truncated description.
- `HouseGameConfirm.tsx` header now reads `N of M selected` (low-confidence rules start unchecked), so it no longer looks like it contradicts "Found M rules".
- Local screenshot harness: `vite --host 127.0.0.1` (the `::` host in `vite.config.ts` fails in IPv4-only containers) plus a `.env.local` (gitignored) holding the Supabase URL and publishable key.
- **Money defects M1–M11 (Notion 09.2) all fixed** — see Phase P3.2 below.
- **Paywall** (`PaywallModal.tsx` + new `paywallCopy.ts`, 5 tests): plan cards with price now sit in the sticky footer beside the CTA (price/features were previously hidden behind the footer, an App Review 3.1.2 risk). Feature list leads with the AI Game Builder and is test-checked against `TIER_LIMITS`. Savings computed and rounded down (47%, was a hardcoded 48%). Headline adapts to the triggering feature.
- **App Store review prompt**: `@capacitor-community/in-app-review@6.0.0`; policy in `src/lib/reviewPrompt.ts` (3+ completed rounds on this device, finished up money, not solo, 120-day cooldown); `useReviewPrompt` on RoundComplete. Mocked in `src/test/setup.ts`. **Requires `npx cap sync ios` + `pod install` on the Mac before archiving.**
- **Invite your group** row on Home (`components/home/InviteFriendsRow.tsx`, `lib/inviteFriends.ts`): shares App Store link (`id6758272932`) + friend code; PostHog event `invite_shared`.
- **Version bumped to 2.5 (7)** in `project.pbxproj`.
- **Domain inconsistency (open):** universal-link docs in `useDeepLinks.ts` say `matchgolf.app`, iOS entitlement allows only `matchgolf.dev`, legal links use `matchgolf.info`. Invites therefore use the App Store link, not an https deep link. Pick one canonical domain before relying on universal links.
- **Supabase outage found 2026-11-21:** project `Fairways` was paused (INACTIVE), so the live app's backend was down. Restored after pausing `Loudcall US` (user's choice) to stay within the free plan's 2-active-project limit. Free projects re-pause after ~1 week idle; upgrading the org to Pro prevents this.
- **`parse-house-game` deployed (v23)** with `format_nines` (M10). Deployed from the *live* source plus that one line, NOT the repo file: the repo version differs from prod (CORS allowlist, required Bearer header) and that drift was not deployed. Verified live: a Nines description returns `format_nines`. A prompt hint explaining Nines scoring is in the repo but not yet deployed.
- **Version is now 3.0 (8)** (P3.5).

Phase P3.2 (money calculation defects, Notion "09.2 Money Calculation Defects") — 2026-11-21:
- **M1** Nines/Defender/Sixes paid $0: 9 call sites passed `HoleInfo[]` as `holesPlayed`. Now `holeInfo.length` in `GamesSection.tsx`, `useGameResults.ts`, `moneyTracker.ts`, `games/houseGame.ts`.
- **M2** Vegas scored ≤1 hole: carryover boolean was passed as `holesPlayed`. Net strokes + carryover flag now passed in the right positions.
- **M3** Live tracker halved Vegas. `teamXEarnings` is $ per player; tracker no longer divides by 2.
- **M4** Match play = **flat stake on the match** (product decision). Live tracker credits the current leader once; `useRoundCompleteState` uses the match game's own `stakes` (same source as the preview).
- **M5** `useSettlementPreview` now calls `useGameResults` and passes Wolf/Vegas/Nines/Defender/Sixes/house game to `calculateSettlement`. Return type fixed to `NetSettlement[]`.
- **M6** Wolf zero-sum: largest-remainder split of lone-wolf hunter shares; 3-player partnered (2-v-1) holes charge the lone hunter both winners' share.
- **M7** Skins: players pay only for skins awarded; unresolved carryover/ties are **refunded** (product decision). Old C-4 tests asserted the leak and were updated.
- **M8** New `src/lib/buildLedgerEntries.ts`: guest balances go to the **round host** (`rounds.created_by` → new `Round.createdBy`); refused with a named error if the host isn't playing.
- **M9** New `isPenaltyPropBet()` in `types/betting.ts`; snake debits the recorded player in `settlement.ts` and `moneyTracker.ts`. `PropBetSheet` says "Who 3-putted?" / "X pays $N each".
- **M10** `format_nines` added to `parse-house-game` VALID_IDS + prompt. `parserParity.test.ts` fails if any catalogue primitive is missing from either list. **Edge function must be redeployed for this to take effect.**
- **M11** `useOfflineSync` upserts on `player_id,hole_number`; no false "synced" toast; failures → `logger.error` (Sentry).
- **Typecheck ratchet:** `scripts/typecheck-ratchet.sh` runs in CI (baseline **137** `tsc` errors (was 220 → 204 → 197 → 196 → 167 → 161 → 157 → 153 → 137)). Lower `TS_BASELINE` as errors are fixed; never raise it.
- New regression tests call the calculators the way the app does (`moneyTracker.callsites.test.ts`) plus randomised zero-sum invariants for Wolf and Skins.

Phase P3.3 (design system v5 "Fairway Day") — 2026-11-21/22, **complete**:
- User picked direction 08 "Fairway Day" from 10 light-mode directions (design canvas artifact "MATCH Design Directions"). Rationale: golfers use the app in full sun, so light mode with dark accents, big numerals, 44px+ targets.
- **Spec: `docs/design/fairway-day.md`** (source of truth for app AND marketing site). Forest `#14532D` primary, lime `#BEF264` highlight (in the `--gold` token slot), ink `#0F1F17`, ground `#FAFAF7`, Sora font, 20px radius. Money: won = Forest, owed = `#B42318`.
- Foundation commit `e5064d3`: tokens in `src/index.css`, Sora in `index.html` + `tailwind.config.ts`, brand hex literals swapped 1:1 in 105 files (#F0EE3A→#BEF264, #0A0A0A→#0F1F17, #F8F8F6/#F5F5F0→#FAFAF7; arbitrary hex kept so `/opacity` modifiers work).
- `scripts/design-screens.cjs`: Playwright harness with a mocked Supabase backend + realistic in-progress round (`BASE` env for port; run vite with `--host 127.0.0.1`; needs `.env.local`).
- 5 agents redesign by area (scoring, round setup + AI builder, results + stats, home + social, shell + account + ui primitives) in separate worktrees; lead merges.
- The website session (matchgolf.info redesign) was sent the full spec.
- **All 5 areas merged** into `claude/matchplay-golf-app-2hb6ib` (merge commits 032adab results/stats, 4e19d47 shell/primitives/account, 8ceee3a scoring, fca0036 home/social/groups, 4157077 setup/AI builder). Agents' worktrees were created from old `main`; each fast-forwarded to `fb6aaa3` first.
- New shared pieces: `src/components/golf/setupUi.tsx` + `setupStyles.ts` (hero card, chips, primary button), `src/components/golf/scorecard/` (ScoreMark, LeaderboardParts), `src/components/golf/results/`, `src/components/stats/` sections, `components/home/HomeHero|HomeActionRow|HomeSections|JoinRoundModal`, `components/profile/ProfileHeader|ProfilePlanCard|TeePreferencePicker|DeleteAccountDialog`, `components/onboarding/OnboardingParts.tsx`, `components/auth/AuthFields.tsx`, `layout/PageHeader.tsx` + `LegalPageLayout.tsx`, `games/money.ts` (`signedMoney()`).
- New tokens: `loss` (#B42318), `on-forest-muted` (#CFE3D6); `--destructive` = loss red. `.data-label`/`.label-sm` are now sentence case.
- Bugs fixed during redesign: tee-sheet close crash (NewRound called nonexistent setters); group-tab ledger rendered under the list (z-10→z-20); "Add to group tab" hidden behind results footer; `$-28` money formatting + missing minus signs in Defender/Nines/Sixes/Vegas; share push used nonexistent `round.course_name`; finish overlay said "All 18 holes" on 9-hole rounds; plus-handicap shown for normal handicaps on friend cards; AI builder/edit Save buttons under the bottom nav (BottomNav now hides on `/my-formats/new`, `/my-formats/:id/edit`, `/groups/:id/house-game/new|edit`).
- e2e selectors updated: `money-tracker.spec.ts` → `getByTestId('money-tracker')`; `ai-game-builder.spec.ts` → `rule-toggle` test id + `data-state`. Still stale (not run in CI): phase02 2.13 `.grid-cols-3 .rounded-2xl p.text-[28px]`, and 2.2 expects Active/Watching/Rounds on a brand-new account (now hidden until the user has rounds).
- File sizes after: Scorecard 631 (still >500: what remains is prop-wiring to already-extracted components; accepted exception), Auth 442; RoundComplete 397, Profile 493, Stats 167, Home 293, NewRound 493, HouseGameConfirm 401, Leaderboard 434.
- Done (P3.5): ScoreMark unified in `ui/score-mark.tsx`, CollapsibleSection deleted, live-money mismatch fixed. Open follow-ups: RoundDashboard, WatchParty, dashboard cards and rarer sheets only got colour/label passes; `pull-to-refresh.tsx` scrollTop check on pages where `main` scrolls.
- **Screenshot harness gotcha:** never run two vite dev servers against the same `node_modules` (e.g. a symlinked worktree): they share `node_modules/.vite` and corrupt each other's deps cache ("Invalid hook call"/duplicate React, every screen shows the error boundary). Clear `node_modules/.vite` and run one server.
- Before/after comparison page: artifact "Fairway Day Redesign" (https://claude.ai/artifact/4FxF3oXEPreUVEWH8qM2hm).

Phase P3.4 (TestFlight CI) — 2026-11-21:
- New `.github/workflows/testflight.yml` (macos-15): on push to `main` (docs/md changes ignored) and manual dispatch → JS deps → unit tests gate → `bun run build` → `npx cap sync ios` → `pod install` → `bundle exec fastlane ci_beta`. Concurrency group `testflight` prevents parallel uploads. Skips with a warning until signing secrets exist. IPA + dSYMs kept 14 days as an artifact.
- New `ci_beta` lane in `ios/App/fastlane/Fastfile`: `setup_ci` temp keychain, App Store Connect **API key** auth (no Apple ID/2FA), imports the Apple Distribution .p12, `get_provisioning_profile`, switches the App target to manual signing for Release **only on the runner** (committed project stays Automatic), build number = max(latest TestFlight build for this version, project build) + 1, `upload_to_testflight`. `TEAM_ID = YPMSN56J9D`.
- **P3.4b (no-Mac releases, 2026-11-23):** `ci_beta` now uses **cloud-managed signing** by default: automatic signing, plus `-allowProvisioningUpdates -authenticationKeyPath/ID/IssuerID` passed to the archive via `xcargs` (do NOT also pass `export_xcargs`: gym 2.242 adds the key to `-exportArchive` itself, and xcodebuild exits 64 with "'-authenticationKeyPath' may only be provided once"), with `export_options: { signingStyle: automatic }`. No `.p12` is needed. The manual `.p12` path is kept as a fallback when `IOS_DIST_CERT_P12_BASE64` is set. Optional App Store submission: `SUBMIT_FOR_REVIEW=true` makes the lane wait for processing, then run `upload_to_app_store` with `skip_binary_upload`, `skip_screenshots`, "What's New" = `RELEASE_NOTES`, `submit_for_review`, `automatic_release` (default true) and precheck off. The workflow_dispatch inputs are `changelog`, `submit_for_review`, `release_notes` and `automatic_release`, so Claude can trigger a TestFlight build or a full review submission with `mcp__github__actions_run_trigger` (workflow `testflight.yml`, ref `main`).
- **Secrets the user must add once** (browser-only guide: `docs/testflight-ci.md`): `ASC_KEY_ID`, `ASC_ISSUER_ID`, and `ASC_KEY_P8` (the .p8 text pasted as-is; `ASC_KEY_P8_BASE64` is also accepted). The API key **must have the Admin role**, for cloud-managed certs. `VITE_SUPABASE_PUBLISHABLE_KEY` already exists. Not yet run end-to-end: needs those secrets. Each release still needs a `MARKETING_VERSION` bump, and App Store metadata/screenshots must already be in App Store Connect (CI only sets "What's New").
- **v3.0 merged to `main`** on 2026-11-23 (PR #3, merge commit `3909868`). The first TestFlight workflow run on `main` skips until the three ASC secrets are added.
- **TestFlight build fix (2026-11-23):** Vite lets an *exported empty* `VITE_*` variable override `.env.production`, so passing missing secrets as `''` would have built an app with no Supabase key (reproduced: bundle had no anon key). The build step now unsets empty `VITE_*` vars and fails if the Supabase URL or key is missing from `dist/assets`. `VITE_SUPABASE_PUBLISHABLE_KEY` is no longer a required secret for TestFlight, because the public anon key is committed in `.env.production`. The three ASC secrets were added by the user on 2026-11-23; the key ID is `H6T3JCJUZZ`.
- **First CI build (run 3) found two more release blockers, both fixed:** (1) `Info.plist` hardcoded `CFBundleShortVersionString` 2.4 / `CFBundleVersion` 6, which overrides the project's `MARKETING_VERSION`/`CURRENT_PROJECT_VERSION`, so even a local Xcode archive would have shipped as 2.4. Both now read `$(MARKETING_VERSION)` / `$(CURRENT_PROJECT_VERSION)`. (2) `App/Config.xcconfig` is gitignored but referenced as the project's base config. The workflow writes an empty placeholder, since `REVENUECAT_API_KEY` is in the App target build settings. The ASC API key auth was verified working in that run (it read TestFlight build 6 of 2.4).
- **First successful Mac-free TestFlight upload: 3.0 (9)** on 2026-11-23 (run 5, `45164729342`, branch head `f3e135e`, about 10 min end to end). Cloud-managed signing, export, upload, Apple processing, changelog and internal-tester distribution all succeeded. **These CI fixes (`9f0f00b`, `8f1b79b`, `f3e135e`) are on `claude/matchplay-golf-app-2hb6ib`, not yet on `main`**, so a push to `main` still runs the old workflow until they are merged. **Merged to `main` in PR #4; 3.1 uploaded to TestFlight from `main` (run 6, 2026-11-23); 3.1 (10) from the PR #5 merge (run 7, 2026-11-24, ~16 min).**

Phase P3.5 (v3.0 release hardening) — 2026-11-22/23:
- **Version 3.0 (8)** in `project.pbxproj` (was 2.5 (7)); the Fairway Day redesign is a major version.
- **Scorecard resumes on the current hole**: it always opened on hole 1. New `lib/scorecardProgress.ts` (`resumeHole`, `lastScoredHole`, `liveMoneyThroughHole`, 8 tests) + `hooks/useResumeHole.ts` (moves once per round after data loads).
- **Live money consistency**: `MoneyTracker` computed only up to the *viewed* hole ("All even" on hole 1 while games showed +$14). Now computes through max(viewed, latest scored hole).
- **Match-result notifications never fired**: `roundCompletionNotifier` searched for game type `'match_play'`; rounds store `'match'`. Its tests used the same wrong literal. Fixed code + tests.
- **AI Game Builder voice input never worked**: it passed `onTranscript`/`continuous` options that `useVoiceRecognition` doesn't accept. Now reads the hook's `transcript` and appends each phrase once.
- **Notifications "Open Settings" did nothing**: `@capacitor/app` has no `openUrl`. Added **`@capacitor/app-launcher@6.0.4`** (native: needs `npx cap sync ios` + `pod install`), mocked in `src/test/setup.ts`.
- House-game share text printed "Invalid Date" (`round.date` → `round.createdAt`); `calculateMatchPlay` early return now includes `format`.
- These four bugs were found by triaging TypeScript errors (TS2367 impossible comparison, TS2339 missing property, TS2353 unknown option). Keep doing this as the baseline falls.
- Refactors: `ui/score-mark.tsx` (`ScoreMarkShape` + `ScoreMark`) with helpers in `lib/scoreMarks.ts`; `golf/scorecard/ScorecardBody.tsx` (Scorecard 714 → 631); `components/auth/GolfCanvas.tsx` (Auth 547 → 442); `CollapsibleSection.tsx` deleted.
- **`parse-house-game` v24 deployed** = previous live source + Nines disambiguation hint. Verified live: a Nines description returns only `format_nines`, unit $2, full handicaps (no invented front/back-nine rule). **Repo/prod drift remains by design**: the repo file additionally has a CORS allowlist and a required Bearer check that were never deployed or device-tested. Test on a TestFlight build before deploying the repo version.
- **e2e (Playwright) fixes**: round helpers in phase06/09/10/20/22 tap "With others" first (mode step; broken before the redesign); `mockAuth` dismisses the scorecard voice tutorial (`match-golf-settings`), whose overlay blocked clicks; phase02 2.2/2.13 no longer assume the shared e2e account is empty. Verified: phase02 14/14, money-tracker 2/2, phase09, ai-game-builder + phase06 + phase10 39/39 (game-name tests use `#format-name`, hole nav uses the `Next hole`/`Previous hole` labels, dashboard test waits for the round name). Not run: `ai-builder-comprehensive`/`ai-builder-scoring` (they call the real AI parser on prod and bill the Anthropic key) and the remaining phase specs.
- **e2e note**: several e2e specs create real rounds in the **production** Supabase project under a shared test account (e.g. the leftover "Double Click Test" live round). Consider pointing e2e at a Supabase branch.
- Running e2e locally: the repo's Playwright expects a browser build that isn't installed in cloud containers; use a temporary config with `launchOptions.executablePath: '/opt/pw-browsers/chromium'`, `webServer: undefined`, `baseURL: http://127.0.0.1:8080` and start vite yourself with `--host 127.0.0.1`.

Phase P3.6 (3.1 "say it and play" AI round builder) — 2026-11-23, merged to `main` (PR #4) with the Mac-free CI fixes:
- **Version 3.1** (`MARKETING_VERSION`), so the automatic TestFlight build on `main` uploads as 3.1, separate from the 3.0 (9) build awaiting App Store submission.
- **Bug fixed: Start round after building an AI game did nothing.** `HouseGameConfirm` → `/new-round` with `preSelectFormatId` jumped to the format step with no course; `useStartRound` returned silently without a course. Now starts at the course step with the format selected, and `useStartRound` toasts "Pick a course first".
- **Bug fixed: fourball match / best ball teams never matched players.** Teams were built from setup-screen ids; `players` rows got DB-generated ids. `useCreateSupabaseRound` now generates player ids client-side and remaps team `playerIds` (`src/lib/remapTeamIds.ts`, tested). Callers pass `localId` per player.
- **Core workflow is now `/play` (`src/pages/QuickRound.tsx`)**: say/type the round -> review -> Tee off -> `/round/:id`. Home hero is `HomeComposer` (compact variant under a live round); the centre tab is a mic to `/play`; "Set up by hand" still goes to `/new-round`.
- **Engine `src/lib/roundPlan/`** (pure, 55 tests in `roundPlan.test.ts`, `describeRound.test.ts`, `planParity.test.ts`): `types.ts` (RoundPlan: words only, never ids), `names.ts` (friend matching: exact > first name > nickname table > 1 typo; ambiguous = ask), `courseMatch.ts` (query variants + ranking; the course API is literal: "Sonoma Golf Club" finds nothing, "sonoma" finds "Sonoma Gc"), `teeMatch.ts` (tee by name, else colour mapped by length with a note: Sonoma GC tees are I–IV), `games.ts` (player-count gates mirror FormatStep, free = match + skins, max stake $500, teams, Vegas seat order), `localParse.ts` (offline parser + `unsaidAmounts`: an AI amount not in the sentence blocks tee-off), `buildDraft.ts` (draft with `assumptions` and blocking `issues`, review `overrides`), `describeRound.ts` ("Same as last time").
- **Edge function `plan-round` (deployed v1, verify_jwt on, per-user rate limit 20/min)**: Anthropic SDK 1.12.0, `claude-opus-5-5`, effort low, structured output (`PLAN_SCHEMA`), server-side fallback beta with a plain retry, zod validation. Live check 2026-11-23: 12/12 sentences correct at 2–4 s, including nicknames, "a buck a hole", "I'm a 12", 80% handicaps, junk flagged as unsupported and an ignored prompt injection. Client falls back to `localParse` after 15 s or on any error and says so.
- **Not supported yet (shown as issues/assumptions, never silent):** scorekeeper not playing (seat 1 is always the creator), junk/prop bets and custom house rules from the sentence, back nine is renumbered 1–9.
- `useRoundBuilder` loads every friend itself (useFriends pages 20 at a time). Analytics: `ai_round_drafted`, `ai_round_started`.
- Harness used for screenshots: a mocked-backend Playwright script (now `scripts/appstore-capture.cjs`; the QA suite's `tests/qa/mockBackend.ts` is the maintained version) covering Home -> compose -> thinking -> review -> tee sheet -> Tee off (verified the inserted round + players payload).
- **Money bug fixed: fourball (2v2) team matches never paid.** Settlement, the live tracker and the in-round preview only handled 2-player match play. `fourballTransfers()` in `games/matchPlay.ts` (each loser pays the stake split across winners: +$20/-$20 a man) feeds all three (`fourballMoney.test.ts`). `calculateSettlement` takes it as a new trailing param.
- **Fourball card overflow fixed** (`LiveLeaderboard.tsx`): team columns lacked `min-w-0`, so long names pushed team B off a phone screen. Players now stack one per line with team initials.
- **`/play` composer** hides the "Try saying" examples once you start typing.
- **App Store screenshots 3.1:** `scripts/appstore-capture.cjs` captures real screens (fictional foursome, embargo-safe money: $20 team match + $2 Sixes) against a mocked backend that honours PostgREST eq./in. filters; framed by `matchplay-marketing/appstore/build.mjs` (tokens read from `src/index.css`). Run vite on 127.0.0.1:8080 and pass `CHROMIUM=/opt/pw-browsers/chromium` (the repo pins its own Playwright).

Phase P3.7 (QA suite) — 2026-11-24, merged to `main` (PR #5, `7b6c615`); the `qa` CI job passed on GitHub in ~4 min:
- **`tests/qa/`** + `playwright.qa.config.ts` + CI job `qa` (ubuntu, ~4 min): every screen (15) at iPhone SE / iPhone Pro Max / iPad audited for render, console errors, overflow past the screen edge, tap targets < 44pt and serious/critical axe WCAG 2 A/AA (colour contrast included); 7 journeys on phone sizes (say-it-and-play incl. the written round/players/team ids, offline fallback, free-tier Pro gating, manual setup, centre tab, score entry, team-match settle-up). Backend fully mocked in the browser (`mockBackend.ts`, incl. the Realtime Phoenix handshake). Screenshots attached to the HTML report (`qa-report/`, CI artifact). Guide: `tests/qa/README.md`.
- **Ratchet baseline** `tests/qa/baseline/<device>/<screen>.json`: 158 known findings at introduction (54 tap targets, 45 `meta-viewport` = zoom disabled on every screen, 40 colour contrast, 7 scrollable-region-focusable, 3 each nested-interactive / button-name / aria-command-name, 3 React dev `ref is not a prop` warnings). New findings fail CI; re-record with `UPDATE_QA_BASELINE=1` only after fixing. Biggest real debt: profile inputs, settings switches, dashboard tabs, review tee chip and player-name buttons under 44pt; muted text (hole yardages, "of 18") below contrast for sun.
- **Bug found + fixed: CSP blocked canvas-confetti's blob worker** (round-complete celebration). `index.html` CSP now has `worker-src 'self' blob:`.
- Flake root-caused, not retried away: the leaderboard's Live/Offline badge depended on an unanswered realtime socket; the mock now answers it. Two clean full runs with `--retries=0`.
- Splash root has `data-splash`; audits wait for it to detach (axe was catching the wordmark mid-fade).
- Run locally in cloud containers: `QA_CHROMIUM=/opt/pw-browsers/chromium bun run test:qa`.
- CI job runs on `ubuntu-24.04` (pinned): `ubuntu-latest` is 26.04 and Playwright 1.59 refuses to install Chromium deps there. Unpin when Playwright is upgraded.
- **First debt paydown (2026-11-24): 158 → 137.** `/play` review: tee chip 36→44pt, player rows ≥44pt; composer examples ≥48pt; Home live hero lime-tile labels ("Thru", "of 18") at full Forest instead of 80% (contrast).
- **Second debt paydown (2026-11-24): 137 → 49.** What remains: 45 × `meta-viewport` (zoom disabled; a deliberate Capacitor choice, left alone) and 4 × `scrollable-region-focusable` on the shared `AppLayout` `<main>` (stats, social, dashboard on SE). Fixed:
  - `ui/switch.tsx`: the button is now a 44pt-tall touch target; the 30pt track is drawn by `::before` (looks identical). Fixes every settings switch app-wide.
  - Profile: inputs `h-11`; home-course clear (`X`) was a `role=button` span inside the trigger button (nested + unnamed) — now a sibling 44pt button labelled "Clear home course"; header "Handicap" label at full strength.
  - Round dashboard: tabs are a `tablist` of 44pt `tab`s with `aria-selected`; back button 44pt + "Back" label; yardage/handicap rows at full muted colour, 11px; scorecard table is a focusable labelled region. **Bug fixed:** player rows sat ~16px right of the hole columns because the name column was `min-w-[80px]` and long names grew it; now a fixed 96px column showing "Jack T.".
  - Home live hero: was a `role=button` div wrapping the delete button (nested-interactive). Now a plain tappable div plus a full-card `<button>` for keyboard/VoiceOver beside the delete button.
  - Contrast: `text-[#14532D]/80` on lime → full Forest in WinnerCard, LeaderboardParts, HoleSummary, AddToGroupTab; StatsHero "/N"; `getMatchPlayStatusColor` returns Fairway Day tokens `text-primary` / `text-loss` (was `text-success` / `text-danger`, 4.2:1).
  - Scorecard: React "`ref` is not a prop" warning gone — `popLayout`'s child no longer carries a ref (moved to an inner div).
  - `QA_DUMP=1` prints every finding with its detail (colours, sizes) — use it to see what a baseline key actually is.
- **Coverage 15 → 25 screens (2026-11-26):** added auth (signed out: `mockBackend(page, { signedIn: false })`), join, watch party, friend profile, onboarding, privacy policy, terms, support, 404 and the paywall (free tier, opened from Profile). Their 29 findings were recorded as baseline, not fixed yet: small legal links on auth/paywall/legal pages, "Go Home" on watch, onboarding name input 36pt, friend-profile "Handicap" contrast, and the paywall `DialogContent` missing a `DialogTitle` (screen readers get no name).

Phase P3.8 (golf game grounding, team aggregate, round-plan evals) — 2026-11-26, on `claude/matchplay-golf-app-2hb6ib` (not yet on `main`):
- **Why:** the user reported the AI builder "doesn't fully understand the games of golf or betting practices", e.g. their own 2v2 game ("add both scores, lower total wins the hole") couldn't be set up at all.
- **Grounding catalogue `supabase/functions/_shared/golfGames.ts`** (~60 games/bets: aliases, rules, money, player counts, `support.status` yes / as / builder / side / no). Researched from Golf Compendium's ~370-entry dictionary, Golf.com, Golf Digest, GolfLink, Golf News Net, USGA. Pure data, loaded by Deno and bun.
- **Shared prompt `supabase/functions/_shared/planRoundPrompt.ts`**: `SYSTEM`, `PLAN_SCHEMA`, `GAME_TYPES`, `userContent()`; the game glossary in the prompt is generated from the catalogue. `plan-round/index.ts` imports it (and keeps zod validation, now with `teamScoring` + `perHole`). `planParity.test.ts` reads the shared module.
- **New team match options** (`GameConfig.teamScoring`: `best` | `aggregate` | `best_and_aggregate`; `GameConfig.matchPayout`: `match` | `per_hole`). `calculateFourballMatchPlay(..., options)` scores low total (partners' net scores added; a hole counts once all four have a score) and low ball + low total (a point each, `holesUp` counts points, `teamPoints`/`teamTotals` per hole). Per-hole bets never close out early. `fourballMoney(game, result, final)` pays stake × holes/points up (per hole) or the stake per man on the match. Wired into settlement, live tracker, preview, GamesSection, LiveLeaderboard ("Low total match" / "Low ball, low total" card), round-completion notifier. Defaults are unchanged for existing rounds (fields only stored when not default). 12 tests in `games/teamScoring.test.ts`.
- **Manual setup**: MatchPlaySection (fourball) shows "Team score on each hole" (Best ball / Low total / Both) and "Money" (On the match / Per hole up); state in NewRound via `components/golf/teamMatchOptions.ts`. NewRound is 501 lines (1 over target).
- **Planner**: `PlanGame.teamScoring` + `perHole`. Resolver normalises: "$5 a hole" between two players → skins without carryovers (same money, says so); money on best ball in a foursome → best-ball match; low total with ≠4 players → blocking issue. Review shows "low total · $5 a hole, a man" (`stakeLabel()`); "same as last time" says the team game back. Team match stake labels now say "a man" (the app always charged per man).
- **Offline parser (`localParse.ts`) 18 → 87/87 eval cases**: comma-less name lists, "me X and Y", "playing X", trailing name lists, "Jack's an 8", team sides only from the clause next to "vs", "best ball match" as one game, shared amounts ("$5 skins and nassau"), "no presses", "ties carry", "I'm a 12", spoken amounts ("a buck", "a quarter", "fifty cents"), and it now flags catalogue games it can't play ("Rabbit") instead of dropping them silently.
- **Bug fixed: correct AI plans were blocked.** `unsaidAmounts` (the money safety check) didn't recognise "a quarter", "fifty cents" or "a buck", so "Vegas, a quarter a point" was rejected as an amount nobody said.
- **Junk definitions fixed**: Arnie was "par after hitting a tree" (that's a barkie) → par on a par 4/5 without hitting the fairway; Polie was "3-putt but par" → holing a putt longer than the flagstick (prop bet list + house-game primitive).
- **Eval suite `evals/round-plan/`** (README there): 87 cases. Deterministic half in CI (`src/lib/roundPlan/evals.test.ts`: engine resolution per case, catalogue coverage, offline parser ratchet `LOCAL_BASELINE = 87`, word-amount safety test). Live half `bun evals/round-plan/run.ts` calls the real prompt with `@anthropic-ai/sdk@1.12.0` (devDependency, same call as the edge function incl. server-side fallback); `--local`, `--grep`, `--repeat`. Reports in `evals/round-plan/results/` (gitignored).
- QA: `mockBackend` takes `plan` (planner reply) and `match` (merged into the round's team match); new journey "low total, $5 a hole" checks the review and the saved game (`teamScoring: 'aggregate'`, `matchPayout: 'per_hole'`). Full QA 91/91.
- **Not deployed yet:** `plan-round` must be redeployed (with the two `_shared` files) for the new prompt and fields; deploy it with the build that ships the client (an older client ignores `teamScoring` and would set up a best-ball match).
- Test baseline: **1393 unit + 3 page tests**, 0 fail. Typecheck 157 (unchanged). Lint 0 errors.

Phase P3.9 (custom games: "a golfer can create almost any game") — 2026-11-26:
- **Shipped:** merged to `main` in PR #7; `plan-round` v4 deployed. **v4 broke every live request** (see P3.10): a boot check (the function's own 401) does not prove the model call works. Fixed in v5.
- **P3.8 merged to `main`** in PR #6 (`982bab8`); `plan-round` deployed as v3 (v2 briefly shipped a placeholder catalogue, replaced minutes later). Deploying with the Supabase CLI returns 403 through this proxy; deploy with the Supabase MCP `deploy_edge_function`, passing `index.ts` plus `../_shared/*.ts` files, then `get_edge_function` to compare.
- **Engine `src/lib/games/custom/`** (pure): `types.ts` (GameSpec), `engine.ts` (`calculateCustomGame`, `customGameTransfers`, `settleCustomGame`), `validate.ts` (plain-English issues), `describe.ts` (the rules as sentences — the review screen and scorecard show exactly what is scored), `presets.ts` (skins, nines, split sixes, acey deucey, dollar a stroke, medal, stableford, quota, nassau, best ball, low total, low ball + low total, high-low, Daytona, Wolfman, Sixes), `round.ts` (`mapSpecPlayers`, `customGamesTransfers`).
  - Blocks: sides (individual / fixed teams / rotating partners by hole range / one vs the field with a lone-score weight); side metric (score, best, worst, total, Vegas, Daytona); contests (low_wins, rank table with ties share|void, vs_par table, diff); ties halve|carry; multipliers (winner_birdie, any_birdie, par3, par5, holes); segments; scoring points|holes; payout per_point|per_segment; money per_man|each_opponent; net; quota.
  - Money accrues per hole between every pair of sides (player-to-player ledger, then netted), so it is zero-sum by construction and works with rotating sides.
  - 37 tests: matches `calculateSkins` (±carry), `calculateNines` and the team match calculator (all three team scorings, per hole) on random scorecards; zero-sum on 12 presets; hand-computed Acey Deucey, Daytona, high-low, Wolfman, Nassau, Sixes, Quota, carryovers, multipliers, net strokes, missing scores, live vs final; validation; rules text.
- **App**: `GameConfig.type 'custom'` + `spec`. Settled in `useRoundCompleteState`, `useSettlementPreview` (live) and `moneyTracker` (`breakdown.custom`); `GamesSection` renders `games/CustomGameSection.tsx` (name, rules on tap, points, live money, bet leaders). `remapTeamPlayerIds` remaps spec player ids. `BettingBreakdownSheet` now lists Vegas/Nines/Defender/Sixes/custom (they were missing) and hides games with no money.
- **Planner**: `PlanGame.custom` (`PlanCustomSpec`, flattened, names as said) → `customPlan.ts` `resolveCustom` (names → seats, `validateSpec`, issues block tee-off). Custom is a Pro game, default $1 a point. Review shows the spec's name + `describeSpec` lines (`data-testid="custom-rules"`) and `stakeLabel` ("$0.25 a point, a man", "$20 a bet"). "Same as last time" says a custom game by name. Unknown game types from a newer server are an issue, not a crash.
- **Structured-output budget**: the API rejects schemas with more than 16 union-typed (`anyOf`) fields or 24 optional ones, which would fail every request. The plan uses 15 nullable fields, so custom games travel in a separate top-level `customGames` list with no nullable fields ("not said" values: `[]`, `1`, `"default"`, `"unsaid"`, `stakeSaid: false`); `wireToPlan()` (shared by the edge function and `run.ts`) turns them into ordinary `games` entries of type `custom`, so the app's `RoundPlan` is unchanged. `planParity.test.ts` fails if the schema goes over 16 `anyOf` or gains an optional field.
- **Prompt**: `GAME_TYPES` + `custom`; `WIRE_CUSTOM_SCHEMA`; block-by-block instructions; 12 worked examples in `_shared/customExamples.ts` (each resolves and validates in `customExamples.test.ts`; six score identically to presets). Events and in-hole decisions (closest, first on, putts, hammer) stay unsupported. System prompt (~4.5k tokens) is sent with `cache_control`.
- **Compatibility**: the app sends `capabilities: ['teamScoring','custom']`; `plan-round` moves custom games into `unsupported` ("Daytona (update the app to play it)") for apps that don't send it, so 3.1 builds on phones never receive a type they can't plan.
- **Catalogue**: split sixes, acey deucey, high-low, Daytona, dollar a stroke, medal ("stroke play" alone is no longer a medal alias), Wolfman, Quota and birdie bonuses are now `yes` (custom). Offline, `localParse` builds the presets in `OFFLINE_PRESETS` (Daytona/high-low need spoken teams) and reports AI-only custom games as not set up.
- **Evals**: 92 cases; 8 converted from "unsupported" to custom expectations, 6 AI-only custom variants (skins birdies double, skins carry + 18 double, nassau 18 double, team Stableford, rotating low total, low ball low total birdies double). Scorer compares custom structure (sides, teams, contests, ties, multipliers, bets, scoring, payout, quota). Engine eval plays `engine.money` cards (dollar a stroke, high-low, split sixes). Offline parser 86/86 of the cases it can set up (`LOCAL_BASELINE = 86`; AI-only cases skipped).
- QA: journeys "custom game: Daytona..." (review rules, $0.25 a point a man, saved spec teams = inserted player ids) and "custom game on the scorecard"; `mockBackend({ games })`. Full QA 95/95.
- Tests: **1464 unit** (+3 page), typecheck 157, lint 0 errors.

Phase P3.10 (plan-round outage fix + model comparison) — 2026-11-26:
- **Outage, 14:57–16:43 UTC:** `plan-round` v4 sent a schema the API refused on every request: `400 "The compiled grammar is too large"`. The nested custom-game object made the constrained grammar too big (a separate limit from the 16-`anyOf` / 24-optional budget, and not checkable offline). The app fell back to the offline parser for every round setup, so golfers saw the "set up without AI" path. v3 (same schema without custom games) was fine. The function logged only the status code, so the logs didn't show why.
- **Fix (v5, deployed 16:43 UTC):** each custom game is now a **JSON string** in `customGames` (`PLAN_SCHEMA.properties.customGames = array of string`), so it stays out of the constrained grammar. The prompt lists the keys (`CUSTOM_GAME_KEYS`). New `supabase/functions/plan-round/validate.ts` (`finalizePlan`) runs zod on the plan, parses and bounds-checks every custom string (`CustomZ`), names a bad one in `unsupported` (`"Daytona (couldn't set it up)"`) instead of failing the whole plan, then applies `wireToPlan` and the capability gate. `wireToPlan` accepts strings too. Model errors now log the API message. Test: `planParity.test.ts` "keeps custom games out of the constrained grammar".
- **`plan-round-eval` edge function** (new, not called by the app): runs the production request with the project's `ANTHROPIC_API_KEY` and returns the plan from `finalizePlan`, so the eval tests the exact production path without a key in the container. It is locked by a one-off token, and only its SHA-256 is in the source. To run a new eval, generate a token, put its hash in `TOKEN_SHA256` and redeploy. Models allowed: Opus 5.5, Sonnet 5.5, Haiku 5.5. `run.ts` takes `--model`, `--effort` and `EVAL_ENDPOINT` / `EVAL_TOKEN` / `EVAL_APIKEY`. `rescore.ts` re-scores saved reports.
- **Scorer:** players and teams are compared by the friend the app's `matchFriend` resolves them to, falling back to first name. "Michael" and "Mike" are both Michael Brooks, which is what the golfer gets.
- **Live eval (92 cases, effort low, first full live run since custom games):**
  - **Opus 5.5:** 92/92, p50 2.2 s, about $0.007 per setup (the cached system prompt is ~93% of input).
  - **Sonnet 5.5:** 90/92, p50 1.8 s, about $0.005. Missed `low-total-threesome` (dropped the game instead of flagging it) and `wolf-carry` (left out "ties carry").
  - **Haiku 5.5:** 89/92, p50 1.7 s, about $0.0003. Dropped "18 counts double" on skins and on a Nassau, setting up the plain game and silently changing the money. It also missed the presses-unsupported note.
  - **Decision:** stay on Opus 5.5. The cheaper models' misses are valid-looking plans with the wrong money, which no check after the model can detect, and the saving is a few dollars a month. Kimi was considered and rejected: no cheaper than Haiku, unverified strict-schema support, and golfers' words and friends' names would go to a China-hosted provider.
- **Merged to `main`** in PR #8 (`dfdd9e4`), so the repo now matches deployed v5. It touches only edge functions and evals, so the TestFlight build is unchanged.
- **Lesson:** after any change to the prompt or schema, run the live eval through `plan-round-eval` before or right after deploying. A 401 smoke test only proves the function boots.
- Test baseline: **1465 unit + 3 page**, typecheck 157, lint 0 errors. Offline parser 86/86.

Phase P3.11 (held-out evals, two money fixes, QA debt to zero) — 2026-11-26/27:
- **16 held-out eval cases** (`novel-*` in `evals/round-plan/cases.ts`, 108 cases in all): custom games the prompt's worked examples never show (par 3s double, par 5s double + 18 triple, a three-point game, Stableford for money, Modified Stableford for money, low ball with carries, team medal, split sixes with void ties, messy-speech low/high, two medals in one sentence, low total with birdies double, worst ball, switching partners at the turn, birdie points, plus two "custom rule + unsupported event" cases: closest-to-the-pin and hammer).
- **Opus, 3 runs per case, found two real money bugs:**
  - **"A buck a point" Stableford paid nothing.** The model used plain Stableford (no stake), so the money was dropped. Fixed twice: the prompt now asks for Stableford with a stake per point, and the resolver (`roundPlan/games.ts` `normalizeGame`) turns any Stableford with a stake into a custom points-for-money game (Modified Stableford table when `modified`), with an assumption saying so. Test in `roundPlan.test.ts`.
  - **Engine bug: match-style (`scoring: 'holes'`) custom games ignored multipliers and carries.** Every won hole counted 1, so "Nassau, 18 counts double" (a worked example), "birdies double" and carried ties silently paid nothing extra. `engine.ts` now counts a won hole as its multiplier × winner-birdie factor, plus carried holes. With no multipliers or carries it is still exactly 1 per hole (all existing differential tests pass). Two new engine tests. The prompt now uses `holes` only for match-style bets paid per bet (`per_segment`).
  - The Wolf and Vegas prompt line now covers carryovers ("with carryovers" was dropped 2 runs in 3).
- **Result:** Opus 108/108 on the final prompt (17 carry/Stableford cases × 5 runs all pass; full × 3 before the last fix: 107/108). **`plan-round` v6 deployed** 2026-11-27 (boot verified; the eval endpoint runs the identical shared files). `plan-round-eval` is v4.
- **QA debt: everything fixed except the deliberate zoom setting** (75 = `meta-viewport` × 25 screens × 3 devices). The paywall sheet's headline is now its `SheetTitle`/`SheetDescription` (screen readers had no name); legal links on Auth and the paywall have 44pt hit areas without changing the line (`inline-block min-w-11 py-[13/15px] -my-…`); "Go Home" on Watch is 44pt; the onboarding name field is `min-h-11`; Public Profile's "Handicap" label has full contrast; the `AppLayout` `<main>` and `PullToRefresh` scroll regions are focusable (`tabIndex=0`, inset focus ring). The QA tap-target audit now follows WCAG 2.5.8's exemption for links inside running text (legal pages).
- Offline parser 88/88 (`LOCAL_BASELINE = 88`). Tests: **1484 unit + 3 page**, typecheck 157, lint 0 errors, QA journeys 20/20, screens 75/75.
- **Merged to `main`** in PR #9 (`6f75297`), so the repo matches deployed v6. The merge includes app changes (engine fix, QA fixes), so it starts a TestFlight build.

Phase P3.12 (team review) — 2026-11-27:
- **Five read-only reviewers** (pages/workflows, games/money, data/backend, AI + voice, code health). The headline findings were checked against the code. Full write-up: artifact "MATCH Golf App Review" (https://claude.ai/artifact/3eamW6opc93uUvPpeTGip3).
- **Fixed during the review:** free users couldn't start a round after a paid Stableford was flagged. `normalizeGame` turns it into a custom game, so "Start without Custom game" sent `dropGames: ['custom']` while `buildDraft` filtered on the type as said. New `playedAsType()` in `roundPlan/games.ts`; `buildDraft` drops by type as said or as played. Test in `roundPlan.test.ts`.
- **Open, security (verified):**
  - ~~`sync-subscription` trusts the client's `isPro`~~ fixed in P3.13.
  - ~~`send-push` takes any `profileIds`~~ fixed in P3.13.
  - ~~"Editors can…" score policies~~ fixed in P3.13.
- **Open, money (verified):**
  - ~~Settle-up without `strokesPerHole`; strokes map only for skins/Nassau; net decided four ways; Wolf never pays; Nassau 3+ pays $0; duplicate auto-presses~~ fixed in P3.13 (Wolf hidden, not fixed).
  - ~~Ghost money booked to the host on the group tab; house-game back-nine skins / par-5 / last-hole doubles~~ fixed in P3.15.
- **Open, reliability (verified):**
  - ~~No `<Toaster />`; offline queue unused; no refetch on resume; channel-name reuse; "Round not found" on a network error~~ fixed in P3.13.
  - ~~"Finish round" by a non-creator; plan-round failures not logged~~ fixed in P3.15.
- **Open, simplify:**
  - ~~Four money paths~~ one `computeRoundMoney()` + golden tests (P3.15).
  - Two AI rule builders: fold `parse-house-game` into plan-round.
  - 49 unreachable files and ~25 unused packages; 3 money formatters; 946 hardcoded hex colours (tokens lack `<alpha-value>`).
  - Auth, profile and subscription are fetched per component (45 / 10 / 13 copies).
  - Stats hit the 1,000-row cutoff.
  - ~~1.1 MB of JS at launch, 21 MB of sign-in videos~~ 733 kB and 3 MB (P3.15).
- **CLAUDE.md corrections:** routes list, migration count (41), voice pipeline, 15 lint warnings (14 `react-refresh` + 1 deps). The "untracked directories" open item is mostly gone: `out/`, `content/`, `public/audio`, `public/screens` no longer exist, while `brand/` and `previews/` are tracked.
- Test baseline: **1485 unit + 3 page**, typecheck 157.

Phase P3.13 (the "this week" list + login) — 2026-11-27/28, **merged to `main` in PR #14 (`32cef6b`)**, shipping as 3.2:
- **Toaster mounted** (`App.tsx`, `ui/sonner.tsx` light, top-centre). QA journey checks a toast shows.
- **Security (all applied/deployed to prod):**
  - `sync-subscription` v21 reads the Pro entitlement from RevenueCat's REST API (`REVENUECAT_SECRET_KEY`, app user id = Supabase user id) and only **upgrades** (expiries come from the webhook). Without the secret it writes nothing and returns `verified: false`. **The secret is not set yet**: until it is, Pro after purchase relies on the webhook (seconds).
  - `send-push` v15: recipients filtered by new service-role function `push_allowed_recipients(sender, targets, round_id)` (migration `20261127000000`): friends or pending requests, co-players, group mates, or friends of a round's players for the watch-party push; blocked excluded. Max 200 recipients, title 120, body 400, data 2 KB.
  - Migration `20261127000100_scores_scorekeepers_only`: dropped the "Editors can …" score policies; scorekeepers can insert/update/delete. Matches the app (`Scorecard.tsx` `canEditScores`).
- **Money:**
  - `lib/buildPlayersWithScores.ts` is shared by the live scorecard (`usePlayersWithScores`) and settle-up (`useRoundCompletePlayers`), so settle-up has per-hole strokes. `useGameResults` always builds the strokes map. Proof: the QA team-match round now settles +$22 (= live tracker), not +$28 (net Sixes scored gross).
  - **One net rule** `games/net.ts` `gameIsNet(game)` = `game.useNet === true`. Settle-up singles/fourball match follow it (no device setting, no net default). Manual setup stores `useNet: true` on every game, like the voice builder.
  - **Nassau with 3+ players** → custom game, everyone plays everyone (`multiNassauSpec`: front/back/total, one bet on 9 holes), by voice (`normalizeGame`, with an assumption; presses off) and by hand (`buildGamesFromToggles`, NassauSection says so).
  - **Wolf hidden** (`games/availability.ts` `WOLF_AVAILABLE = false`): manual setup hides it, the voice builder leaves it out with a note. Re-enable once the scorecard records the wolf's picks.
  - Presses: unique index `(round_id, start_hole, initiated_by) NULLS NOT DISTINCT` (migration `20261127000200`, prod had no duplicates); only the creator's phone runs auto-press; a 23505 insert counts as done.
- **Sync:** `useOnResume` (native resume, visible tab, online) refetches the round; `lib/realtime.ts` `uniqueChannelName` on every round-scoped channel; failed/offline score saves are queued in IndexedDB (`SCORE_QUEUED_EVENT` updates the banner count), pending scores override server ones on load, the queue replays only the latest per hole; the last loaded round is cached and shown when there's no signal; a lost signal shows "Couldn't load this round" + Try again (Scorecard, Leaderboard), not "Round not found".
- **Login (App Store review "Can't get past the login splash screen", Sep 16):** no sign-ups May → 23 Sep, consistent with the free-plan backend being paused, and sign-in failures were invisible (no toasts). Now: form-level error text (`lib/authErrors.ts`, "Can't reach MATCH right now…"); 15 s timeout on `/auth/v1/` requests (custom fetch in `integrations/supabase/client.ts`); launch carries on after 6 s with the session saved on the phone; the splash timer no longer restarts on re-render. **Upgrading Supabase to Pro is the real fix for pauses.**
- Bug found by the toasts: results auto-shared (and toasted) again on every round refresh. Guarded once per round.
- QA: journeys for offline save + sync, server-down sign-in (fails on the old code), hung refresh, splash; screen audits wait for animations. Full QA 105/105.
- Tests **1494 unit + 3 page**, typecheck **153** (baseline lowered), lint 0 errors (15 warnings).
- **Version 3.2** (`MARKETING_VERSION`): 3.1 was submitted to App Review from `main` 33fdb5c (App Store session) without this work, so it ships in 3.2. Don't start a review submission while 3.1 is in review (Apple allows one open submission per app); the App Store session runs `testflight.yml` with `submit_for_review`.

Phase P3.14 (App Store screenshots by CI; numbered P3.12 on its own branch) — 2026-11-27:
- 3.1 screenshots (6 × iPhone 6.9" 1320×2868, 6 × iPad 13" 2064×2752) live in `ios/App/fastlane/screenshots/en-US/`. Product-page creatives (header 3840×1646, search 3840×2560, universal 5244×2950) are in `docs/appstore/product-page-images/`; they are not uploadable via the API yet, so add them in App Store Connect by hand.
- New lane `ci_screenshots` (deliver: screenshots only, `overwrite_screenshots`, no binary/metadata, never submits).
- **Custom Product Pages**: `appstore/product-pages.json` (4 pages: Say it and play, Betting games, Voice scoring, Settle up; promo text + screenshot order) synced by `scripts/appstore/product-pages.mjs` (`status` / `check` / `sync [--dry-run] [--submit]`) on a dependency-free API client `scripts/appstore/asc.mjs` (ES256 JWT, paging, retries, screenshot upload). Matched by name; live/in-review pages get a new draft version; never deletes. Guide: `appstore/README.md`.
- Workflow `.github/workflows/appstore.yml` (replaces `appstore-screenshots.yml`): on merge to `main` touching screenshots or the config it uploads screenshots then syncs pages (as drafts); PRs run a dry-run check; manual dispatch `task` = status | product-pages | screenshots, `submit_pages`, `app_version`. Pushes from Claude's branch don't trigger Actions, so it only runs from `main`.
- `ios/App/fastlane/.gitignore` ignored `screenshots/**/*.png`, so the first merge (PR #10) shipped no images; now un-ignored for `en-US`. The listing is not en-US (Apple: "Cannot add localization due to app name"), so `ci_screenshots` copies the en-US folder to every locale the editable version already has, and pages use `"locale": "auto"` (the app's `primaryLocale`). Product Page Optimization and In-App Events are also in the API; not built.
- **One review submission for app + pages:** Apple allows one open review submission per app, so `ci_beta` with `SUBMIT_FOR_REVIEW` now only sets "What's New" via deliver (`submit_for_review: false`) and then runs `product-pages.mjs submit --with-app`, which attaches build `APP_BUILD_NUMBER` to the editable version, sets `releaseType` (AFTER_APPROVAL unless `AUTOMATIC_RELEASE=false`), and submits it together with **every** draft Custom Product Page (including the hand-made "MATCH GOLF" page). Export compliance comes from `ITSAppUsesNonExemptEncryption=false` in Info.plist. deliver is no longer used for this: it tried to add an en-US localization and Apple refused (listing is en-CA); `submit --with-app` now sets "What's New" (`RELEASE_NOTES`) on every existing language. App Store workflow task `submit-release` (inputs `build_number`, `release_notes`) submits an already-uploaded build without rebuilding; `age_rating` (JSON) answers new age-rating questions. 2026-11-29: Apple required `socialMedia`; owner answered **yes** (social feed, friends, public profiles, watch-party chat).
- Pages created 2026-11-28 (drafts): Say it and play `ppid=e9799cb6-257c-40ec-8c18-588d3cfbca84`, Betting games `b8b0542c-9d39-4cf5-b5c5-e19ce2aef199`, Voice scoring `1cf8ee69-c2bb-4efc-9db7-07343e660ce7`, Settle up `f4dd5d74-741b-4442-b45b-68d0a7abe9f1`, MATCH GOLF (user-made) `3971b989-dab7-47e5-94ab-91cfdcfcfc57`. App Store id `6758272932`.
- 3.1 was never submitted; 3.2 (PR #14, the app session's login/money/sync/security fixes) is the release submitted with the 5 pages.
- **Certificate limit:** every cloud-signed CI build creates a "Created via API" Apple Development certificate; at ~10 Apple refuses ("Your account has reached the maximum number of certificates"). `scripts/appstore/certs.mjs` (`list` / `revoke-ci`, App Store workflow tasks `certificates` / `revoke-ci-certificates`) lists them and revokes only DEVELOPMENT certs named "Created via API". `testflight.yml` now runs `revoke-ci` before every build. On 2026-11-28 the team had 10 CI certs + Rishi's own development, Developer ID Application and iOS Distribution certs; the 10 were revoked.

Phase P3.15 (agent team: one money calculation, Wolf, reliability, launch speed) — 2026-11-29/30, on `claude/matchplay-golf-app-2hb6ib`:
- **How it ran:** the orchestrator (this session) split the work into four agents, each in its own git worktree (`.claude/worktrees/agent-*`), with no file overlap; they couldn't push, deploy or touch prod. Two container restarts interrupted three of them; their worktrees survived and replacement agents finished from the uncommitted state. The orchestrator reviewed each branch, merged it, re-ran every check on the combined code, applied the migrations and ran the full QA suite. Lesson: agents should commit after each item, so a restart loses little.
- **One money calculation (Agent A):** `src/lib/games/roundMoney.ts` `computeRoundMoney(input)` (+ `moneyLedger.ts` for netting, `hooks/useRoundMoney.ts`) is the only money source for the live tracker (`calculateLiveMoney` is a wrapper), the preview (`useSettlementPreview`), settle-up (`useRoundCompleteSettlements`) and `RoundDashboard`. `settlement.ts`, `moneyTracker.ts`, `useGameResults` lost ~1,000 lines of duplicated logic. `roundMoney.golden.test.ts`: 10 hand-checked rounds, each through all four screens, equal totals summing to zero (net match, Nassau + auto-press, skins with carries, best-ball match, low total per hole, the QA round Sam +$22, 3-player Nassau custom, props with a snake, a ghost round, a 9-hole round). Game cards (`GamesSection`) follow the same rules: the match card uses `gameIsNet`, the skins card counts every fully scored hole, a snake shows as what the player pays.
  - **Ghost money:** the group tab (`buildLedgerEntries`, `useAddToTab`) leaves every ghost settlement off, like the results screen's ghost pot (shared `splitGhostMoney`); it no longer books it to the host.
  - **House games:** back-nine skins paid $0 (holes 1-9 searched for back-nine scores); `calculateSkins` takes a first hole. "Par 5s double" only added a label and "last hole doubles" only doubled bonuses on hole 18/9: both now multiply every per-hole bet (skins incl. carries, bonuses, greenies, Stableford, BBB, Vegas, Nines, Defender) on the round's last hole; both together = ×4. Nassau/Sixes/Rabbit/Quota have no per-hole stake (the rules screen says so).
  - **2-player Nassau on 9 holes** pays one bet (front and overall were the same holes, paid twice).
- **Wolf is back (Agent D):** `WOLF_AVAILABLE = true`. Scorecard card `scorecard/WolfPickBar.tsx`: "Sam is the wolf", the scorekeeper taps a partner, Lone wolf or Blind wolf (blind only before anyone scores the hole; always alone; pays `blindWolfMultiplier`, default 2×), Change keeps the wolf. The stored truth is `GameConfig.wolfPicks`; `lib/games/wolfRound.ts` `resolveWolfResults`/`withWolfResults` derives `wolfResults` from picks + scores (score corrections re-score), attached in `useSupabaseRound`/`useRoundData`, so money still flows through `calculateWolfStandings`. A fully scored hole with no pick is "Pick needed" and stays out of the money (chips jump to earlier holes). Catch-up on 17-18 (18-hole only): last on points, ties to the earliest seat; a saved pick keeps its wolf. `wolf.ts` bugs fixed: running carryover never reset; Wolf card carryover default `?? true` → false; hole summary for 3 players. Setup note corrected (partners 2 a man, lone 4 from each, blind 8). Voice builder plans Wolf again (carryover, empty picks).
- **Scorekeeper writes (Agents B + D), migrations applied to prod:**
  - `20261128000000_finish_round_scorekeepers`: `finish_round(round_id)` (SECURITY DEFINER, `is_scorekeeper`, sets only `status`/`updated_at`). The only `rounds` UPDATE policy is creator-only, so a promoted scorekeeper's finish matched 0 rows, PostgREST said 200 and the app navigated to results while the round stayed live. `lib/finishRound.ts` (falls back to the UPDATE + `.select('id')` before the function exists); `useFinishRound` awaits the server and stays put on failure; non-scorekeepers don't see Finish / End round early ("The scorekeeper finishes the round").
  - `20261128000100_set_round_games_scorekeepers`: `set_round_games(round_id, games jsonb)` (scorekeepers only; array ≤256 KB; sets only `games`/`updated_at`). `lib/saveRoundGames.ts`; every `updateGames` goes through it; failures toast instead of vanishing. Any scorekeeper can now rewrite the round's games (incl. stakes), which matches the game settings sheet they already see.
- **AI fallback logging (Agent B):** `lib/planRoundClient.ts` returns `{plan}` or `{plan: null, fallback: {reason: timeout|http_error|network|invalid_response, ms, status?, server_error?}}`; `reportPlanFallback` → `logger.error` (Sentry) + PostHog `ai_round_fallback` (offline network failures only a breadcrumb). Never logs the sentence or friends' names (tested).
- **Launch speed (Agent C):** startup JS (entry + modulepreloads) **1,169 → 733 kB raw, 371 → 227 kB gzip**; web bundle 34.7 → 16.9 MB. Sentry (`lib/sentrySdk.ts`), Session Replay (`sentryReplay.ts`, +5 s) and PostHog (`posthogSdk.ts`) load by dynamic import after first paint (`lib/whenIdle.ts`). `lib/sentry.ts`/`posthog.ts` are facades that queue calls in order (max 100) and replay them; `initSentry()` catches uncaught errors/rejections until Sentry's handlers take over, and an early error loads the SDK at once. Tested in `sentry.test.ts`/`posthog.test.ts`. Sign-in videos 20.8 → 3.0 MB (re-encoded, no audio) + `golf-bg-poster.jpg` shown first; the form never waits on a video.
- Measured with `bun run build` and a script summing `dist/index.html`'s entry + modulepreload chunks.
- Checks on the merged code: **1607 unit + 3 page**, typecheck **137**, lint 0 errors (14 warnings), build OK, **QA 107/107** (incl. the new Wolf journey).

Phase P3.16 (website live AI builder; numbered P3.15 on its own branch) — 2026-11-30:
- New edge function **`site-game-builder`** (v1, `verify_jwt = false` in `config.toml`) powers the "Now try it with your group's game" demo on matchgolf.info (`matchgolf` repo, `src/components/site/GameBuilderDemo.tsx`). It is a copy of `parse-house-game` (same prompt, Haiku model list and sanitising; **keep them in step** when the prompt changes) with website-only guards: only `Origin` matchgolf.info / www / the workers.dev preview, per-IP 5/min and 20/hour, 300 parses/hour per instance, 400-character cap, nothing stored. Verified live: 200 in ~3.5 s from matchgolf.info, 403 from any other origin. Cost is Haiku-sized (fractions of a cent per parse) on the project `ANTHROPIC_API_KEY`.
- Not used by the app. Deploy with the Supabase MCP `deploy_edge_function` (the management API returns 403 through this proxy).

Phase P3.17 (Report + Block for App Review 1.2) — 2026-11-30/12-02, **merged to `main` in PR #21 (`a8fa8f7`)**, shipping in 3.2:
- **Why:** answering the age rating's social-media question "yes" made Apple require "user-generated content: yes", and with it Guideline 1.2: users must be able to report offensive content and block abusive users, and reports must be acted on. The app had neither. The user chose to ship only this fix in 3.2 (built on `claude/report-block-3-2` off `main`); P3.15 waits for 3.3.
- **Report:** `components/social/ModerationMenu.tsx` (44pt ⋯ on other people's content, never your own) → `ReportSheet.tsx` (six reasons, optional details ≤500, "Thanks. We'll review it within 24 hours."). Surfaces: watch-party chat, round chat, round comments, feed rounds, public profiles. Stored in **`content_reports`** (reporter, target type/id, target user, reason, details, status open/reviewed/actioned; unique per reporter+target, duplicates count as success; RLS: insert/select own only).
- **Block:** same menu + profile header, with a confirm. **`user_blocks`** (blocker-only RLS). Blocking deletes any friendship/request between the two; hides their messages, comments, feed rounds and profile ("You blocked [name]" + Unblock), their friend requests and search results. Server side: friendships INSERT policy `NOT is_blocked_with(friend_id)` (new SECURITY DEFINER `is_blocked_with`, pinned to `auth.uid()`), and `push_allowed_recipients` excludes blocks both ways. Shared store `useBlockedUsers` in `hooks/useModeration.ts`.
- **Terms:** section 8 "Objectionable Content and Abusive Users".
- **Owner review:** reports in `content_reports` (Supabase SQL editor); remove the content row or delete the account, then set `status = 'actioned'` (or `'reviewed'`). PostHog `content_reported` (type + reason only) for a Slack destination (**not set up yet: owner to add one to #match-alerts**); also `user_blocked` / `user_unblocked`.
- Migration **`20261130000000_content_reports_and_blocks` applied to prod** (the existing friendships INSERT policy name was checked first so the block check replaces it rather than sitting beside it).
- Test infra: `src/test/setup.ts` exposes jsdom's `NodeFilter` and input/textarea/button classes (dialog/sheet tests); `useModeration` has a `__setModerationClientForTests` seam (other files replace the Supabase module).
- QA journey "report a watch-party message and block its author" (`mockBackend({ watchMessages })`). A worktree needs the gitignored `.env.local` copied in or every QA screen renders blank.
- Checks on the PR: 1515 unit + 3 page, typecheck 153, lint 0 errors, QA 107/107, CI green.

Phase P3.18 (AI builder: requests that don't make sense) — 2026-12-02/09, in 3.3 (PR #37, submitted to App Review 2026-12-09):
- **Why:** the user wants the builder to cope when golfers ask for games that can't be played, don't make sense or aren't golf, with the review screen adapting rather than failing, and a bigger grounding and eval set.
- **Taxonomy.** `UNSUPPORTED_REASONS` in `roundPlan/types.ts`: `not_golf`, `unknown_game`, `side_bet`, `game_builder`, `in_hole`, `format`, `limit`, `not_money`, `house_rule`, `conflict`, `unclear`. The planner returns `{said, why}` for each thing it didn't set up. Apps that don't send the `reasons` capability (3.2 and older) still get plain phrases, with `house_rule` dropped (`plan-round/validate.ts`). `conflict` and `unclear` block tee-off until acknowledged; the rest are notes.
- **Review screen** (`components/play/PlayReview.tsx`, `PlaySheets.tsx`, `PlayNotARound.tsx`):
  - Red items sit at the top, under the sentence, each with one-tap fixes (`DraftFix`: apply an override, or open the edit / course / stake / teams / paywall / Game Builder sheet).
  - Examples: "Play Nines instead · $1 a point" for Vegas in a threesome, "Leave out", "Keep $1,000,000", "Search" for a missing course.
  - A "Not set up" card explains each note by reason (side bets go on the scorecard, house games go in the Game Builder, and so on).
  - Stakes are tap-to-edit: quick amounts, a typed amount, or "No money, just for fun". The team sheet picks partners.
  - A sentence that isn't a round (bowling, a Masters bet, "the usual" with no history) gets its own screen offering last round's games, examples, "Say it again" and "Set up by hand".
  - Overrides accumulate (`roundPlan/overrides.ts` `mergeOverrides`). Analytics: `ai_round_fix`, plus `issue_codes` / `not_set_up` / `not_a_round` on `ai_round_drafted`.
- **Catalogue** (`_shared/golfGames.ts`): 67 games (30 yes, 1 as, 4 builder, 14 side, 18 no) and 12 round terms (`ROUND_TERMS`: beer stakes, mulligans, gimmes, winter rules, max score, other hole counts, strokes given, mixed tees, shotgun, big groups, not golf, "the usual").
  - New games: keep score, team Nassau, team skins, the three-point game, against par, pot / sweeps, skins pot, two best balls / Cha Cha Cha, shootout, bisque, Calcutta, string game, putts and fairways stats, gross and net.
  - Gross and net is now `yes`: two custom games, one gross and one net.
- **Prompt rules added after live runs:**
  - Keep absurd amounts and percentages as said; the review screen asks the golfer to check them.
  - "5-5-10": set $5 and name the $10 total as a limit.
  - Different amounts on different games are normal. Only one game at different amounts per player is a limit.
  - Two custom bets that differ only in net or gross (low net $10, low gross $5) are two games.
  - A spoken correction ("five, no wait, ten") is not a conflict. The prompt's own conflict example used to be one.
- **Evals: 202 cases** (108 base + 94 edge in `evals/round-plan/edgeCases.ts` and `edgeCasesMore.ts`). Edge cases carry `why` (the reason expected) and `draft` (the issue, the fix offered, `then` overrides, ready to tee off afterwards). These are checked offline through `buildDraft` in `evals.test.ts`. Offline parser 137/140 (`LOCAL_BASELINE = 137`); it now reads "$2.50", shared amounts over comma lists and skips filler words ("um", "like").
- **Live (Opus, effort low, `plan-round-eval` v9): 201/202**, p50 2.1 s, ~$1.80 a full run. It was 179/183 before the prompt fixes. The one miss passes 5/5 on repeat.
- **`plan-round-eval`** is v9 with a new token (hash in source; the token itself only in the session scratchpad). Its `_shared/golfGames.ts` is a comment-stripped copy with the same entries. Deploy the real file when `plan-round` goes to production.
- **`plan-round` v9 deployed to production 2026-12-09** (see P3.21). 3.3 sends the `reasons` capability; older clients get plain phrases.
- QA: screens `play-review-fixes` and `play-not-a-round`. Journeys: Vegas threesome → Nines, not a round (bowling), and beer + greenies + Zombie Golf + mulligans with the stake sheet.
- Checks: **1676 unit + 3 page**, typecheck 133, lint 0 errors (10 warnings), QA 120 + 1 timing flake on round-complete (passes 6/6 alone).

Phase P3.19 (classification check across models) — 2026-12-09, on `claude/matchplay-golf-app-2hb6ib`:
- **Why:** the user asked to make sure good models do the classification (sorting what can't be set up into the 11 reasons, spotting "not a round").
- **New held-out set `evals/round-plan/classifyCases.ts`** (77 cases: 62 labelled items mostly worded unlike the catalogue and prompt (a few, e.g. disc golf, pickleball, "improve your lie", are catalogue aliases), plus 15 ordinary rounds that must flag nothing). Not in `CASES` and not in CI; don't tune the prompt against it. Run with `run.ts --set=classify` (`--set=all` for both). The offline parser can run it too (no `aiOnly`).
- **New report `evals/round-plan/classify.ts`**: per-reason precision/recall, macro-F1, false alarms on ordinary rounds, blocking (conflict/unclear) recall/precision, not-a-round accuracy, `--matrix` confusion matrix. `rescore.ts` also finds classify cases.
- **Results** (full set × 2 runs, after the owner topped up): Opus 5.5 medium 124/124 items right, macro-F1 1.00, main set 202/202; Opus low 122/124 (misses "three-jacks" = snake) and 201/202; Sonnet low 119/124, main set 197/202 (five games/settings dropped silently: wrong money); Haiku low 113/124 (blocks tee-off with `unclear` for an unknown game and the snake, sets up disc golf/pickleball, plays "reverse skins" silently); offline parser 6/62. No model flagged anything on the 30 ordinary-round runs. Opus medium costs the same per setup (~$0.008) and adds ~0.2 s p50 / ~0.5 s p90.
- **Decision: Opus 5.5, effort medium, one call.** `plan-round/index.ts` now sends `effort: "medium"` (deployed in `plan-round` v9) and `run.ts` defaults to medium. Table and misses in `evals/round-plan/README.md`.
- **Outage 2026-12-09 ~10:28–10:35 UTC: the project's Anthropic balance ran out** during four parallel eval runs, taking down production `plan-round`, `parse-house-game` and `site-game-builder` (400 "credit balance is too low"). The owner topped it up. Follow-ups: turn on auto-reload; alert on plan-round model errors.
- **Evals have their own key (plan-round-eval v11, deployed 2026-12-09):** it reads `ANTHROPIC_EVAL_API_KEY` only and returns 503 `not_configured` if it's missing or equal to the app's `ANTHROPIC_API_KEY` (verified live: 503 until the secret is added). The owner creates the key in a separate `Evals` Anthropic workspace with a monthly spend limit and saves it as a Supabase Edge Function secret (steps in `evals/round-plan/README.md`). **The owner added the key on 2026-12-09; verified the same day** (one request through plan-round-eval succeeded, ~$0.002; the same call had returned 503 before the key was added). v11 redeployed the v10 files unchanged except `index.ts`.
Phase P3.20 (3.2 and 3.2.1 App Store submissions; numbered P3.16 on `main`) — 2026-12-02/08:
- 3.2 (13) built from `main` 29959f9 (Report and Block + PR #22 test fix). Two macOS runs failed on npm downloads (hung install, then tarball integrity errors): just re-run.
- `product-pages.mjs`: `latest()` prefers a page's editable draft; `sync` skips pages already waiting for review; `submit` leaves out a page with no screenshots (Apple: "App screenshot missing") and names it, instead of failing the app submission.
- Merging a PR from a Claude session may not start `testflight.yml`; dispatch it by hand on `main`.
- Submitted 2026-12-02: 3.2 (13) + Say it and play, Betting games, Voice scoring, Settle up (Waiting for Review). MATCH GOLF was left out (no screenshots); it is now in `product-pages.json` with screenshots 1-6 and no `promotionalText`, which keeps the text written in App Store Connect. Submit it once the 3.2 review closes (one open submission per app).
- **3.2 approved and live** (`READY_FOR_SALE`, review submission COMPLETE) on 2026-12-03, with the four pages. New App Store task `submit-pages` submits drafts without uploading: `product-pages` re-uploads screenshots, and Apple refuses to submit a page while its screenshots are processing ("Asset is being processed"). Status now prints app versions and review submissions.
- **MATCH GOLF submitted 2026-12-03 17:44 UTC** (screenshots 1-6, its own promo text), with identical drafts of the four live pages (submission `87780a36`, Waiting for Review). A retry stopped mid-upload left a screenshot stuck "upload in progress", which locked the page inside an unsent submission. The fix was the new `unsubmit-pages` task, then `product-pages` (clean re-upload), then `submit-pages` about 10 minutes later. `submit` now also sends an unsent submission left by an earlier run. Never stop a job that is uploading screenshots.

- **App description (2026-12-03):** the live description had hard line breaks mid-sentence (pasted wrapped text). Rewritten in `appstore/description.txt` (sections, bullets, Wolf left out while hidden); `submit --with-app` now sets it, Apple doesn't allow description edits on a live version, so it ships as **3.2.1** (no app code changes since 3.2), submitted 2026-12-08 after MATCH GOLF was approved. `submit --with-app` now creates the App Store version (`APP_VERSION`, set by `ci_beta`) when none is open for editing. **3.2.1 (9) submitted 2026-12-08 16:32 UTC** (submission `42c80725`, Waiting for Review, automatic release). The TestFlight run uploaded and processed the build, then failed on Apple's internal-tester step (`buildBetaDetails` not found), so it was submitted with the App Store task `submit-release` (`build_number` 9, `app_version` 3.2.1). Fixes on the way: `submit-release` now passes `app_version`; `submit` picks the open version from the full list (Apple's `appStoreState` filter missed 3.2.1, which the upload had already created); `status` lists every app version.

Phase P3.21 (3.3 release) — 2026-12-09:
- `main` (3.2.1 release tooling, P3.20) merged into `claude/matchplay-golf-app-2hb6ib`; `MARKETING_VERSION` **3.3**. PR #37 to `main` carries P3.15 (one money calculation, Wolf, scorekeeper writes, launch speed) and P3.18/P3.19 (AI builder reasons + fixes, classification check).
- `appstore/description.txt`: lists Wolf again and custom games (Daytona, Acey Deucey, split sixes, low ball, low total); the review screen's "tells you why and offers a fix". It is set when 3.3 is submitted.
- **`plan-round` v9 deployed** with the repo files (the full `golfGames.ts`, not the compact copy); downloaded back and all five files are byte-identical to the repo. Boot check 401 without a user. The model path is the same code `plan-round-eval` ran 202/202 today.
- **Merged to `main` in PR #37 (`759818b`).** The merge started `testflight.yml` on its own this time (run 48289802209); a manual dispatch queued behind it and was cancelled. Check for a push-triggered run before dispatching.
- **3.3 (9) uploaded to TestFlight** (11:27 UTC, ~10 min) and **submitted for review 2026-12-09 11:28 UTC** after 3.2.1 was approved (READY_FOR_SALE): App Store task `submit-release` (`build_number` 9, `app_version` 3.3, release notes below), submission `26af3489`, WAITING_FOR_REVIEW, automatic release. It created the 3.3 version, attached build 9, and set "What's New" and the new description on en-CA.
- What's New: Wolf is back (scorekeeper picks the partner or lone wolf on the scorecard); more games (Daytona, Acey Deucey, split sixes, low ball and low total); say it and play tells you about anything it can't set up with a one-tap fix; the money adds up the same on every screen; any scorekeeper can finish the round; faster launch and a smaller download.

Phase P3.22 (3.4: Dynamic Island, onboarding once, UI audit) — 2026-12-09, merged to `main` (PR #45):
- **Why (user report):** pop-down banners were hidden by the Dynamic Island; onboarding had no visible next step; onboarding should only ever show once.
- **Toasts under the island:** Sonner 1.7 ignores `offset` on screens ≤600px and used its 16px `--mobile-offset`. `ui/sonner.tsx` now sets `offset` and `mobileOffset` to `{ top: calc(var(--safe-top) + 8px), left/right/bottom 16px }`. New CSS var `--safe-top: max(env(safe-area-inset-top), 59px)` in `index.css`; `.pt-safe-content` uses it. `OfflineBanner` is auto-height: colour behind the island, text row (36px) below it. Watch Party header and the scorecard tour's close button use `--safe-top`.
- **Onboarding's Next was under the keyboard:** no `@capacitor/keyboard`, so the iOS keyboard slides over the web view and covered the bottom CTA on the autofocused name/phone/handicap steps. New `hooks/useVisualViewport.ts`; `Onboarding` sizes itself to the visible area (`fixed`, height = `visualViewport.height`), so Next sits just above the keyboard. Return advances (`enterKeyHint`). Bottom CTA respects the home-indicator inset.
- **Once ever:** `lib/tutorialsSeen.ts` records onboarding and the three tours (`app`, `scorecard`, `ai_builder`) on the phone (localStorage) and the profile. The name step saves `has_onboarded: true`, so quitting mid-flow never brings it back; a finished user on `/onboarding` goes home; `OnboardingRedirect` redirects only if the profile says not onboarded *and* this phone never saw them finish. Scorecard tour was shown up to 3 rounds; now once, any Skip/close counts, checkbox removed, Back/Skip/close 44pt. App tour copy updated (say it and play, not the old + button).
- **Migration `20261209000000_onboarding_once` (applied to prod):** 14 April profiles stuck at `has_onboarded = false` (sent to onboarding on every launch) marked done; `profiles.tutorials_seen text[]` (38 players who have played get `app`, `scorecard`); `mark_tutorial_seen(key)` (SECURITY DEFINER, caller's row only, keys whitelisted, authenticated only). Old clients are unaffected.
- **UI audit:** screen audit gained a Dynamic Island check (phones: no button, field or toast in the top 54pt; all 25 screens clean). New opt-in button sweep `tests/qa/sweep.spec.ts` (`QA_SWEEP=1`) tapped every control on 18 screens at iPhone SE and Pro Max. Fixed what it found:
  - Back on a screen opened from a push or link left a **blank page** (`navigate(-1)` with no history): `hooks/useGoBack.ts` falls back to Home; 13 screens.
  - 11 sheet close buttons 32-36pt and mostly unlabelled → 44pt + "Close"; side-bet winner chips, breakdown-sheet player tabs, friend-search tabs, composer Clear, group sheet Add/remove → 44pt.
  - Stroke allocation and Create group sheets had no `SheetTitle` (VoiceOver had no name; React warned).
  - QA mock: PATCH returns the updated row like PostgREST (the empty reply made Profile's autosave loop in tests only).
- **Version 3.4** (`MARKETING_VERSION`). **Merged to `main` in PR #45 (`5fa9b62`); 3.4 (9) uploaded to TestFlight** (run 48345080655, started by the merge). 3.3 (9) is still Waiting for Review; Apple allows one open submission, so 3.4 can be submitted once 3.3's review closes. **Submit build 10** (App Store task `submit-release`, `build_number` 10, `app_version` 3.4): it has the new opening screen (P3.23); build 9 does not. That submission also applies the new subtitle and keywords (P3.24). **3.3 was approved (READY_FOR_SALE) on 2026-12-09, and 3.4 (10) was submitted at 20:22 UTC** (submission `ab490520`, Waiting for Review, automatic release) by the scheduled task the owner approved (now deleted). The submission created version 3.4, attached build 10, and set What's New, the description, subtitle and keywords. The five product pages went in again with it.
- Checks: **1685 unit + 3 page**, typecheck 133, lint 0 errors (10 warnings), build OK, QA 127/127 (3 new journeys), sweep 18/18 on both phones.

Phase P3.23 (opening screen redesign) — 2026-12-09, **merged to `main` in PR #46 (`f4e92a5`); 3.4 (10) uploaded to TestFlight** (run 48354632229, started by the merge):
- **Why:** user: "Gotta make the opening page better" (screenshots were from a pre-3.4 build: the toast under the clock and the hidden Next are what 3.4 fixes).
- **New `components/auth/AuthLanding.tsx`** (Auth.tsx 457 → 393): wordmark top-left; headline "Say the game. / We keep score." (lime second line); one line on what it does; a demo card that types a spoken round and shows the chips MATCH sets up from it (3 real examples, loops; static with reduced motion). On iPhone, **Continue with Apple** is on the first screen (was behind Create account), then "Sign up with email" and "Already have an account? Sign in". Web keeps Create account. Apple sign-in logic in `hooks/useAppleSignIn.ts`.
- Video overlay darker through the middle so text reads on short screens (SE checked).
- Dropped the redundant "Account created" (onboarding is the welcome) and "Signed out" (the landing shows it) toasts.
- Checks: 1685 unit + 3 page, lint 0 errors, build OK, QA 127/127.

Phase P3.24 (free App Store marketing; numbered P3.22 on `main`) — 2026-12-09:
- **`appstore/listing.json`** (promo text ≤170, subtitle ≤30, keywords ≤100, checked by `listing.mjs check` in the App Store PR check) and **`scripts/appstore/listing.mjs`** (`show`, `promo`, `nominate [--submit]`). App Store workflow tasks: `listing`, `listing-promo`, `nominate`, `nominate-submit`.
- **Promotional text set** on 3.2.1 (live) and 3.3 (in review): "Golf trip coming up? Tell MATCH the course, your group and the bet in one sentence…". It is per version, so `promo` writes the live version and every newer one. Change it any time, no review.
- **Subtitle was blank** on the live listing. New subtitle "Golf scorecard & side bets" and keywords (`betting,skins,nassau,wager,score,tracker,handicap,stableford,vegas,press,foursome,money,settle,group`: no words already in the name/subtitle) went to App Review with 3.4 (submission `ab490520`, 2026-12-09). Old keywords: `golf,scorecard,match play,nassau,skins,golf betting,handicap,voice scoring,golf score,leaderboard`.
- **Featuring nomination** (`appstore/nomination.json`, type APP_ENHANCEMENTS, publish from 2026-12-15) via `POST /v1/nominations` (Apple rejects `launchInSelectedMarketsFirst`; every PATCH must include `submitted` or `archived`). **Submitted to Apple 2026-12-09** with the owner's OK.
- **In-App Event artwork ready** in `appstore/event/`: `event-card-1920x1080.png` (text top-left, bottom third clear for Apple's overlay) and `event-details-1080x1920.png`, built from `card.html`/`details.html` (Sora, Fairway Day forest/lime, phones cropped from the 3.1 App Store screenshots) with Playwright. Text in `event.json` (badge MAJOR_UPDATE, "Make up your own game", custom games + Wolf). **Automated (2026-12-09, owner's request "set up the in-app event when 3.3 goes live"):** `scripts/appstore/event.mjs` (`check` / `status` / `create`; App Store workflow tasks `event` and `event-status`) creates the event as a draft from `event.json` (starts a day after creation, runs `days` = 21, every territory the app is sold in, app's primary locale, both images). `product-pages.mjs submit` (with or without the app) adds draft events to the review submission and leaves out an incomplete one rather than failing the app. PR #47 (the event tooling) was not merged when 3.4 was submitted, so 3.4 went without the event. **3.4 was approved (READY_FOR_SALE, submission `ab490520` COMPLETE) by 2026-12-11.** PR #47 merged to `main` 2026-12-11 (`64a5929`); the `event` task created **"3.3 custom games" as a DRAFT** (2026-12-12 12:00 UTC to 2027-01-02, 175 territories, en-CA, both images). `submit-pages` sends it to App Review on its own; it also re-sends the five product pages, which show as editable drafts (PREPARE_FOR_SUBMISSION). **First `submit-pages` (2026-12-11 11:14 UTC) failed:** "Say it and play"'s draft has a screenshot stuck "upload in progress" (409 "Asset is being processed"), and `submit` threw on it before reaching the event, leaving an unsent submission holding Betting games and MATCH GOLF. `submit` now leaves out a page in that state (like an incomplete event) and carries on; the unsent submission is reused on the next run. **PR #52 merged (`7975e94`); second `submit-pages` (11:58 UTC) failed too:** Apple requires a `deepLink` on the event ("You must provide a value for the attribute 'deepLink'"), and the app has no working one: Info.plist registers **no URL scheme** (`useDeepLinks.ts` documents `matchgolf://` but iOS never sends it), and the only associated domain, `matchgolf.dev`, doesn't load (no AASA file). The run left an empty unsent submission `52ff4988` (the PATCH to send it got 409 "does not have any items"; `submit` should skip sending when every item was left out). The event went to review with 3.5 on 2026-12-11 (P3.30). The merge also started a TestFlight build (3.4 (11)): the PR touched `testflight.yml` itself, which isn't in `paths-ignore`. Nothing needs that build. `testflight.yml` now ignores `appstore/**`, `scripts/appstore/**` and `appstore.yml`.
- Not done yet: a Product Page Optimization test.
- **2026-12-11:** 3.3 and 3.4 are both READY_FOR_SALE (3.4 was submitted by another session on 12-09). `submit-pages` sent the five Custom Product Pages (submission `9bf14aa3`, WAITING_FOR_REVIEW). The event was refused: Apple requires `deepLink` (409 "missing a required attribute ... 'deepLink'"). This session first pointed the event at the App Store page; `main` (P3.30) has since registered `matchgolf://` and uses `matchgolf://play`, which wins: the event goes to review with 3.5 (see P3.30).

Phase P3.25 (Apple Watch app, first version) — 2026-12-09, on `claude/apple-watch-app`, merged to `main` in PR #49 (`7efec1f`):
- **Why / decision:** the user asked to start the Apple Watch version. Notion 09.4/09.6 said a watch app should wait for the native-rewrite decision; the user chose instead a **native SwiftUI watch app on top of the Capacitor iPhone app, no rewrite**, v1 = **scores + live money**. The rewrite argument assumed the watch needed a Swift copy of the money engine; it doesn't, because the engine is pure TS and runs on the server. Guide: **`docs/apple-watch.md`**.
- **Watch app `ios/App/MatchWatch/`** (watchOS 10, bundle `dev.matchgolf.app.watchkitapp`, target `MatchWatch`, embedded in App via "Embed Watch Content"): live rounds list (auto-opens a single one), hole screen (par/yards/SI, scores, stroke dots, to-par), Digital Crown score entry (starts at net par, names the score, moves to the next unscored player, success haptic), money sheet, connect screen, demo mode (`-demo rounds|hole|entry|money`).
  - `Core/` is plain Foundation Swift and a Swift package: **23 XCTest cases pass on Linux** (Swift 6.1.2 toolchain in the scratchpad; CI uses the runner's). `App/` (SwiftUI, WatchConnectivity, Keychain) can't compile on Linux: it was only syntax-checked (`swiftc -parse`); the `Apple Watch` workflow builds it on macOS.
  - Offline: scores go into a file-backed queue first (one per player+hole), uploaded after; refusals (403 etc.) are dropped, signed-out keeps them, pairing a different account clears them.
  - Polls the round every 15 s (watchOS forbids Realtime's websocket outside audio apps).
- **Auth:** the watch has its **own** Supabase session. `watch-api/pair` (phone's JWT) mints a single-use magic-link token with `auth.admin.generateLink` (no email sent); the phone sends it over WatchConnectivity `transferUserInfo`; the watch exchanges it at `/auth/v1/verify` (`type: email`, falls back to `magiclink`). Sharing the phone's refresh token would trip Supabase's reuse detection and sign the phone out. Phone sign-out (user → null in `useWatchPairing`) queues a sign-out to the watch; a pending pair is cancelled first. **The verify exchange is only tested against a fake server.**
- **Edge function `supabase/functions/watch-api/`** (`verify_jwt` on, reads use the caller's JWT so RLS applies): `POST pair`, `GET rounds` (live, last 3 days, max 10), `GET round?id=`. Payload v1 built by **`src/lib/watch/watchRound.ts`** (app transforms + Wolf results + `computeRoundMoney` + `formatMoney` + `resumeHole`; 15 tests incl. agreement with `computeRoundMoney` on a net skins+Nassau foursome) and shipped as the generated **`engine.bundle.js`** (`bunx bun@1.3.9 scripts/watch/build-engine.ts`, the bun CI pins; logger swapped for a console stub). **Any change to `src/lib/games` or anything the bundle imports needs a rebuild (CI `--check` fails otherwise) and a `watch-api` redeploy.** Deployed as v2 in P3.26.
- **Phone:** `ios/App/App/WatchBridgePlugin.swift` (Capacitor `WatchBridge`: `status`, `sendPairing`, `signOut`; events `needsPairing`, `statusChanged`), registered in `MatchBridgeViewController`. `src/lib/watchBridge.ts` (pair only if a watch with MATCH is paired and not signed in as this user; one token a minute unless the watch asks; 9 tests incl. one that the watch's hardcoded Supabase URL/key equal `.env.production`) and `src/hooks/useWatchPairing.ts` (mounted in `AppContent`). Needs a native rebuild (new Swift file), not just a web update.
- **Xcode project:** edited only by **`scripts/ios/add-watch-target.rb`** (xcodeproj gem; idempotent; `--check` in CI). It adds the target, files, scheme `MatchWatch`, embed + dependency, `WatchBridgePlugin.swift`, and copies `MARKETING_VERSION`/`CURRENT_PROJECT_VERSION` from App (Apple requires them equal). **After a version bump or a new watch Swift file, re-run it.**
- **CI:** `ci.yml` checks the bundle is fresh; new `.github/workflows/watch.yml`: Linux `swift test` + project check, then macOS-15 unsigned watchOS device + simulator builds and demo screenshots (artifact). Path-filtered (macOS minutes cost 10×). **Not run yet** (pushes from Claude branches don't start Actions; a PR does).
- **Before release:** test pairing on a real phone + watch; App Store Connect will require Apple Watch screenshots for the version; App Review notes should mention the watch connects through the phone. (Bundle-id registration and `.p12` signing of the watch target are handled by `ci_beta` since P3.26.)
- Checks: **1709 unit + 3 page**, 23 Swift, typecheck 133, lint 0 errors (10 warnings), `build:dev` OK.

Phase P3.26 (Apple Watch: research, agent team, first real builds, first TestFlight) — 2026-12-10/16, on `claude/apple-watch-app` (PR #49):
- **Research first** (user asked for "deep web research" on trusted developers' strategies): four researchers + a report writer; report `reports/Apple Watch build strategy.md` and notes in `research_notes/` (both kept out of git via `.git/info/exclude`). Chosen strategy: Anthropic's long-running-agent harness (task list, commit per item, a green CI run as proof) + Geoffrey Huntley's single build lane (only the integrator pushes and runs CI) + agent-teams sizing (three workers, separate files, own worktrees). Carlini's lesson: don't parallelise a shared blocker such as a first compile.
- **First watchOS builds:** run 1 failed before compiling (missing gitignored `App/Config.xcconfig`; `watch.yml` now writes the placeholder like `testflight.yml`, and lists every compiler error in the job summary). Run 2: device + simulator builds **passed first time** (Xcode 16.4) with demo screenshots, which showed blank lime toolbar buttons.
- **Worktree gotcha:** `isolation: worktree` agents start from `main`, not the session's branch. Each agent had to reset to the watch branch; tell them in the prompt.
- **Watch UI agent:** toolbar glyphs visible (black $ on lime, lime arrows on grey; root `.tint` makes watchOS fill buttons with lime and draw the glyph in lime), last row scrolls clear of the bottom bar, opaque sheets (`presentationBackground(.black)`), compact score entry via `ViewThatFits` for 40/41mm, Connect screen background, demo hole opens on the last finished hole.
- **Connectivity agent:** refresh + flush queue on every scene-phase `.active`, poll only while active (`LivePoller` in Core); `PairFailure`/`PairingGate` (refused vs untried tokens, asks the phone for a fresh one, dedupe, 20 s spacing, stops after 3 refusals); phone answers a watch ask even inside the cooldown and won't invalidate a newer token in flight; `WatchSessionHub` singleton (activate on load and at app launch in `AppDelegate`, re-activate after deactivate, sanitise payloads, retain `needsPairing` until JS listens, `status().pendingAsk`); `.backgroundTask(.watchConnectivity)`. Token lifetime = project Email OTP Expiration (default 3600 s; **not yet checked in the dashboard**). Swift tests 23 → 36, `watchBridge.test.ts` 19.
- **Release agent:** Xcode **26.3** pinned in `testflight.yml` and `watch.yml` (uploads need Xcode 26 since Apr 2026; 26.2 breaks watch export, FB21322904; a Linux check fails if the two differ or use latest/26.2); `ci_beta` registers `dev.matchgolf.app.watchkitapp` idempotently (Spaceship `BundleId.find`/`create` with the API key) and syncs watch version/build on the runner; `.p12` fallback signs both targets; `ios/App/fastlane/watch_ipa_check.rb` stops the upload unless `Payload/App.app/Watch/MatchWatch.app` is there with matching versions, `WKApplication`, companion id and a signature; `add-watch-target.rb` keeps Embed Watch Content before `[CP]` phases (re-run after `pod install` in `testflight.yml`), new `ios/App/MatchWatch/Info.plist` (`WKApplication`, export compliance); screenshots on an Ultra 3 simulator at 422×514, checked and alpha-stripped by `ios/App/fastlane/watch_screenshots.py`.
- **CI "money bundle is up to date" had failed on every push of this branch:** the bundle was built with bun 1.4.4, CI pins 1.3.9, and the two name variables differently (`round` vs `round2`; same code). Rebuilt with `bunx bun@1.3.9 scripts/watch/build-engine.ts`; the script now warns when the local bun differs from `ci.yml`'s pin and prints that command. CI fully green on `ff59e25` (lint/test/build, iOS sync, QA).
- **`watch-api` v2 deployed** 2026-12-10 via the Supabase MCP (`verify_jwt` on). Downloaded back: `index.ts` byte-identical to the repo; `engine.bundle.js` identical apart from 12 emoji the deploy stores as literal characters instead of `\uD83C…` escapes (same JS strings). Check: 401 without auth, and the function's own `{"error":"unauthorized"}` with the anon key, so it boots and loads the bundle. Version 1 had gone out with the bun 1.4.4 bundle, which runs the same code.
- **Xcode 26.3 build passed** (watchOS 26.2 SDK) with 422×514 screenshots, and again on the combined branch (`ff59e25`, all three agents merged). Not yet proven: a signed archive + TestFlight upload with the watch app, pairing on a real phone + watch (the server side is deployed).
- Checks: **1719 unit + 3 page**, 36 Swift, 42 watch TS tests, typecheck 133, lint clean, `build-engine --check` and `add-watch-target.rb --check` pass.
- **First TestFlight build with the watch (2026-12-11):** 3.4 is approved, so Apple closed its TestFlight train ("Invalid Pre-Release Train. The train version '3.4' is closed"; that is why `main`'s TestFlight run on `cbe84e7` failed). The watch branch merged `main` (PR #48) and is now **3.5** (App and MatchWatch, via `add-watch-target.rb`). After merge: 1722 unit + 3 page, typecheck 133, lint 0 errors. **`main` moved to 3.5 too** (PR #50, P3.28).
- **3.5 (10) with the watch app uploaded to TestFlight** 2026-12-11 (run 48771818229, dispatched on `claude/apple-watch-app` at `012594e`, ~15 min): `ci_beta` registered `dev.matchgolf.app.watchkitapp` on team YPMSN56J9D, cloud-managed signing signed both targets, the IPA check passed ("dev.matchgolf.app 3.5 (10) embeds dev.matchgolf.app.watchkitapp 3.5 (10)"), Apple accepted the upload and the tester note was set. `main`'s 3.5 (9) uploaded just before it (no watch). **Pairing works on real hardware** (owner, 2026-12-16): the watch signed in from the phone and showed the live round's scores. Still to try on hardware: scoring from the watch, the money sheet, and the edge cases in `docs/apple-watch.md` item 5.
- **PR #49 made ready (2026-12-16):** merged `main` (invite loop, `matchgolf://`, Maestro flows); **version 3.6** (3.5 (12) is live, so its train is closed); watch screenshots `01…04_WatchUltra_0N.png` committed to `ios/App/fastlane/screenshots/en-US/`. **Release path fixed for the watch:** App Store task `submit-release` now runs `product-pages.mjs prepare` (new: open/create `APP_VERSION`, attach `APP_BUILD_NUMBER`, no submission), then `fastlane ci_screenshots` onto that version, then `submit --with-app`, so a brand-new version gets the watch screenshots before it is submitted. On a merge with no version open, `ci_screenshots` skips with a notice (`SCREENSHOTS_ONLY_IF_OPEN`) instead of failing (which also skipped the product-page sync). Checks after the merge: 1730 unit + 3 page, typecheck 133, lint 0 errors, bundle fresh, watch target in step.
- **Maestro e2e broke on PR #49 (fixed):** `ios-e2e.yml` built with `-sdk iphonesimulator`, which forces every target, including the embedded `MatchWatch`, onto the iPhone simulator SDK, so the watch's asset catalog failed (`CompileAssetCatalogVariant … MatchWatch.app`). `| tail -n 30` hid the failure and the job died later at `simctl install` (IXErrorDomain 13). Now: destination only (`generic/platform=iOS Simulator`; Xcode builds the watch for the watchOS simulator), full log to `build.log`, compiler errors printed and the step fails. The App Store PR check was cancelled by the shared `appstore` concurrency group (another session's dispatches replaced the pending run); it re-runs on the next push.
- **PR #49 merged to `main` (2026-12-21, `7efec1f`)** with the owner's OK despite 2 red Maestro flows ("Groups - open a group and build its house game with the AI builder", "Builder - build and save a personal game format from Profile": "Build my game" not found). Both fail the same way on branches with no watch code (PRs #57/#58 merged with them red), so they predate the watch; **still to fix.** After the merge: Apple Watch ✅, App Store ✅ (`screenshots` skipped with its notice: no version open), CI cancelled by newer `main` pushes, **TestFlight 3.6 (9) uploaded** (run 50789778605; IPA check "dev.matchgolf.app 3.6 (9) embeds dev.matchgolf.app.watchkitapp 3.6 (9)"). **Next, owner's call:** test watch scoring + money sheet on 3.6 (9); add the App Review note ("The Apple Watch app connects through the iPhone app. Sign in on the iPhone and it pairs on its own."); then App Store task `submit-release` with `app_version` 3.6 and build 9.
- **Queue gotcha:** `testflight.yml`'s concurrency group keeps only **one pending** run; a newer run replaces the waiting one (GitHub cancels it, even with `cancel-in-progress: false`). The first watch dispatch was cancelled by the push run from merging PR #50. Dispatch only once the run ahead of you is in progress, or nothing else is queued.

Phase P3.27 (Maestro native iOS tests; numbered P3.25 before the watch merge) — 2026-12-09, **merged to `main` in PR #48 (`cbe84e7`)**, all 16 flows green; the Maestro job takes ~45–50 min:
- **Plan:** `docs/testing/native-e2e-plan.md`. **Guide:** `.maestro/README.md`.
- **Fake backend, never production:** `tests/qa/fixtures.ts` holds the QA data + PostgREST handling (`buildState`, `handleRequest`, `realtimeReply`), shared by the browser suite (`tests/qa/mockBackend.ts`, Playwright routes) and **`tests/native/server.ts`** (Bun HTTP + realtime WS on `127.0.0.1:54321`; `POST /__scenario` resets to a `BackendOptions` scenario, `GET /__writes` returns what the app saved; password `golf1234`). The test build uses `E2E_MOCK_BACKEND=1 VITE_SUPABASE_URL=http://127.0.0.1:54321` (a vite plugin adds the host to the CSP; CI fails if the bundle still contains the production URL) and CI adds `NSAllowsLocalNetworking` to Info.plist for that build only. Fixture join code is `FARE42` (join codes never contain I, O, 0 or 1).
- **23 flows** (16 at first) in `.maestro/` (account, setup, scoring, money, social, profile), each starting with `subflows/start.yaml` (scenario + clean app) and signing in through the real form. **`.maestro/coverage.json`** maps every `App.tsx` route to flows or a written reason; `src/lib/maestroCoverage.test.ts` fails on a missing route or flow. 12 routes covered at first; **P3.26 adds 7 flows** (24 watch-party report + block, 31 public profile, 42 rounds list + dashboard, 50/51 group house game build + edit, 52/53 personal format build + edit), so every signed-in route is covered except `/my-formats` (no button opens it on iPhone) and `/join` (link/QR only; the app registers no URL scheme). Fixture options for them: `groups`, `houseGame`, `formats`; `parse-house-game` answers `HOUSE_GAME_PRIMITIVES` ($5 Nassau, auto-press 2 down, birdie bonus); `get_watch_party_stats` answers when `watchMessages` is set (the results screen's Watch Party card).
- **CI `ios-e2e.yml`** (macos-15, ~35 min): unsigned Debug simulator build, fake backend, Reduce Motion on, `MAESTRO_DRIVER_STARTUP_TIMEOUT=300000`, warm-up launch, then all flows. It prints the fake backend's request log and every screenshot (base64 JPEG) into the job log, because this cloud session can't download Actions artifacts (404); decode with `scripts/maestro-screens-from-log.sh job.log out/`.
- **Agent review loop:** after each run a triage agent sorts failures (app / test / harness / environment) from screenshots + code, a second check verifies any "app bug" before it is reported, and a visual agent reviews passing screens.
- **First app bugs found (by the visual review agent, verified in the screenshots, fixed):** with the keyboard open, onboarding's progress bar sat on the status-bar clock (header dropped `pt-safe-content`); the scorecard's "Watching this round live" / "View only" banner sat under the status bar (it rendered above `ScorecardHeader`; the banner stack now renders below the header, which owns the safe-area padding).
- **Runs so far:** 1/3 → 0 (driver timeout) → 5/13 → 12/16 → 15/16 → 14/16 (games list below the fold; one missed "Sign in" tap, now retried) → 15/16 (review list scrolled past the team match line; now scrolls back up) → 14/16 (a missed "Set it up" tap, now retried) → cancelled at the 45-min job limit (raised to 75; the match line check was dropped: iOS exposes that row in a way no pattern matched, and the Sixes line plus the saved round cover it) → 14/16 (fake backend bug: POST never stored rows, so a just-created round read back as "Round not found"; inserts are now stored and returned like PostgREST) → **16/16 green**. P3.26 first run (23 flows): 19/23. Fixed: **app bug** `useSubscription` reported "loaded, not Pro" while its own `useAuth()` was still reading the session (no user yet), so the group AI builder showed Pro users the paywall; it now stays loading until auth finishes. Test bugs: the builder flows tapped the "Describe your game" heading, not the text box; the report flow tapped before the sheet opened (now waits for it and checks the saved `content_reports` row). Harness: the run's first launch came up as a blank web view, so `sign-in.yaml` relaunches once if the landing doesn't appear. Before the two layout bugs, every failure was a test, harness or runner problem (wrong labels: the centre tab is "New round", onboarding's button is "Next"; iOS merges a row's text, so names need regex; cold-simulator driver timeout; no App Store products on the simulator so the paywall can't show prices; artifact upload rejects ":" in flow names).
- **Results screen buttons sat on the home bar** (user report): `RoundCompleteActions` used `pb-safe`, which is 0 (legacy class). Now `pb-[max(calc(env(safe-area-inset-bottom)+12px),24px)]`; the page's scroll padding is `pb-60` so the last card clears the footer. The legacy `.pb-safe` class (index.css) was `0`, so `JunkBetSheet`, `PaywallModal`'s sticky CTA, `AppTutorial`, `Auth`'s form and `AppLayout` (nav hidden) also sat on the home bar; it is now `max(env(safe-area-inset-bottom), 16px)` (P3.26, PR #51). QA 127/127 after.
- Maestro web (Chromium) can't run in this container (ChromeDriver/Chrome version mismatch), so flows are checked on CI only.

Phase P3.28 (version 3.5 on `main`) — 2026-12-11:
- Apple approved 3.4 and closed its TestFlight train, so every 3.4 upload is refused ("Invalid Pre-Release Train. The train version '3.4' is closed"; `main`'s TestFlight run on `cbe84e7` failed this way). **`MARKETING_VERSION` 3.5** on `main` (owner's request). The Apple Watch branch (`claude/apple-watch-app`) is also 3.5, so its TestFlight builds share the 3.5 train; `ci_beta` picks the next free build number, so both can upload.

Phase P3.29 (invite loop + round funnel) — 2026-12-11:
- **Why:** prod data showed 92% of rounds have one app user; guests added by name never get the app. 
- **Claim a seat:** migration `20261211000000_claim_guest_seat` (**applied to prod**): `list_open_seats(code)` (unclaimed, non-ghost players of a not-complete round) and `claim_guest_seat(code, seat)` (sets `players.profile_id = auth.uid()` if still empty, else raises `seat taken`; already-in returns the round). Both SECURITY DEFINER, authenticated only.
- **Host:** `InviteGroupSheet` opens once per round (after the scorecard tour) for the creator when the card has guests; one Invite per guest shares a personal text (`lib/roundInvite.ts`: App Store link + code + "pick <name>"). Also reachable from Share code → Invite Player.
- **Guest:** `/join` → Continue → "Which one are you?" seat picker (or "just watch") → `/round/:id`.
- **PostHog events:** `round_created` (+ `round_id`, `guests`), `round_hole_scored` (once per hole per round), `round_invite_shown` / `round_invite_sent` / `round_invite_closed`, `round_seat_claimed`. Funnels must be built in PostHog by hand (not connected here).
- **Shipped:** merged to `main` in PR #54 (`7d358fc`); 3.5 (11) uploaded. **3.5 (12)** (from `a6ff76d`, includes this work) was submitted on 2026-12-11 (another session) and is live. Invite promo text from `appstore/listing.json` was published on 3.5 on 2026-12-16 (App Store task `listing-promo`; that run's later "Custom product pages" step failed separately).
- QA: `mockBackend({ guestTim: true })` + RPC mocks; journeys "invite: host sees the invite sheet", "invite: join by code and claim a seat".

Phase P3.30 (a deep link for the In-App Event, in 3.5) — 2026-12-11:
- **Why:** Apple won't review the "3.3 custom games" event without a `deepLink` (P3.24), and the shipped app had none. The owner chose to fix it in 3.5 and submit the event with 3.5.
- **`matchgolf://` registered** in `ios/App/App/Info.plist` (`CFBundleURLTypes`). It never was, although `useDeepLinks.ts` documented it, so no `matchgolf://` link has ever opened the app. The only associated domain, `matchgolf.dev`, doesn't load (no AASA), so universal links don't work either (see the P3.1 domain note).
- **`useDeepLinks.ts`:** new `routeForDeepLink(url)` (tested in `useDeepLinks.test.ts`) and a `matchgolf://play` route to `/play`. Two bugs fixed: a custom-scheme link lost its first segment (iOS puts it in the host: `matchgolf://round/ID` became `/ID`, unhandled), and `…/join?code=X` opened the join screen with the code "join".
- **Event:** `appstore/event/event.json` `deepLink: "matchgolf://play"`; `event.mjs` sends it and `check` requires one. It must go to review with 3.5 or later. Run the App Store task `event` just before `submit-release` for 3.5 (that re-dates the draft to start a day later), and `submit-release` adds the draft event to the same submission.
- `product-pages.mjs submit` no longer tries to send a submission when every item was left out (Apple: "does not have any items").
- **Shipped:** PR #53 merged 2026-12-11 (`a6ff76d`, after merging PR #54's invite loop from `main`); **3.5 (12)** uploaded to TestFlight by the merge (run 48777503199). The `event` task re-dated the draft (2026-12-12 13:00 UTC to 2027-01-02) with `deepLink`, then `submit-release` (`build_number` 12, `app_version` 3.5) **submitted 3.5 + the event at 12:10 UTC** (submission `52ff4988`, the empty one left by the failed run, reused; Waiting for Review, automatic release). 3.5 also ships the invite loop (P3.29) and PR #48's layout fixes. What's New (owner-approved, written before #54 landed, so it doesn't mention invites): "The buttons on the results screen now sit above the home bar. The \"watching live\" banner and the onboarding progress bar stay clear of the status bar. Links to MATCH open the right screen in the app."
- The five product pages are in review separately (submission `9bf14aa3`, sent 11:24 UTC, not by this session). Push the invite promo text (`listing-promo`) once 3.5 is live (P3.29).
- **3.5 approved and live (READY_FOR_SALE), checked 2026-12-16**; submissions `52ff4988` and `9bf14aa3` COMPLETE; the "3.3 custom games" event is **PUBLISHED**. Settle up, Voice scoring and MATCH GOLF pages APPROVED; Betting games and Say it and play show PREPARE_FOR_SUBMISSION (a new draft beside the live page). Apple has closed the 3.5 TestFlight train, so `main` (still `MARKETING_VERSION` 3.5) must go to **3.6** before its next TestFlight upload. **Invite promo text pushed to 3.5 on 2026-12-16** (`listing-promo`, run 49852196581): "New: invite your group. Add friends by name, text each one a code, and they claim their spot on the card. Everyone sees live scores and who owes who."
- **Product pages sync fix (2026-12-16):** `sync` failed with 409 "Too many screenshots" (Betting games' iPhone set held 10 leftovers from a stopped upload that per-screenshot deletes didn't clear). `syncScreenshots` now deletes every screenshot set of that type (Settle up had a duplicate set) and creates a fresh one, and clears a new set if Apple hands it back non-empty (PRs #56, #57). Verified: the `product-pages` task synced all five pages (6 + 6 screenshots each). The `product-pages` job in `appstore.yml` now runs only on push, `status` and `product-pages` (it was also running on `listing-promo`, `nominate`, `event`, etc.).
- **Invite In-App Event (2026-12-21):** `event.json` now describes "3.5 invite your group" (badge MAJOR_UPDATE, "Bring the whole group", deep link `matchgolf://play`), art `invite-card.html` / `invite-details.html` → `invite-*-png` built from QA screenshots `phone-invite.png` (host invite sheet) and `phone-seat.png` (guest seat picker). The App Store task `event` creates it as a draft; it goes to review with `submit-pages` once submission `6738b638` closes (one open submission per app).
- **Product pages submitted 2026-12-21 11:23 UTC** (App Store task `submit-pages`, submission `6738b638`, WAITING_FOR_REVIEW): all five pages (Say it and play, Betting games, Voice scoring, Settle up, MATCH GOLF). The "3.3 custom games" event shows PUBLISHED.

Phase P3.31 (version 3.6 on `main`) — 2026-12-21:
- 3.5 was approved (P3.30), so Apple closed the 3.5 TestFlight train. The owner asked for `main` to go to **3.6**; the Apple Watch PR (#49) had already set `MARKETING_VERSION` 3.6 when it merged, so PR #59 only carries these notes. Next TestFlight uploads from `main` are 3.6.

Phase P3.31 (tournaments) — 2026-12-16/21, on `claude/tender-galileo-4h8wv5` (PR to `main` opened 2026-12-21; **migration applied to prod 2026-12-21**):
- **Why:** owner asked for tournaments. Other sessions confirmed nothing was decided or promised before (the AI builder still answers "tournament" with "start one round per group": `golf_games.ts` ROUND_TERMS big-field entry).
- **Model:** a tournament links ordinary rounds (one per group, any number of days) via `rounds.tournament_id`. Each group keeps its own games, scorekeeper and settle-up; the tournament only reads scores. Formats: net (full playing handicap, no match differentials), gross, Stableford (net points). Entry fee × entrants = pot; paid places from field size (`defaultPayouts`: 1 / 60-40 / 50-30-20 / 40-30-20-10); ties split the prizes of the places they cover; unreached places go to the leaders; cents, always the whole pot. Same entrant across days = profile id, else name.
- **Code:** `src/lib/tournament/` (`leaderboard.ts`, `fromBoard.ts`, `api.ts`, `share.ts`, 13 tests), `hooks/useTournament.ts` (20 s polling), pages `NewTournament.tsx` ("Start one" / "I have a code" + pick your live round) and `Tournament.tsx` (code, pot, leaderboard, share). Home row "Tournament"; round Leaderboard shows a trophy button when the round has a tournament (`useRoundTournamentId`, its own query: `transformRound` is unchanged because the Apple Watch money bundle imports it and CI checks that bundle); deep link `matchgolf://tournament/ID`; BottomNav hidden on `/tournament/new` (it covered Create). PostHog: `tournament_created`, `tournament_round_added`, `tournament_invite_shared`.
- **Migration `20261216000000_tournaments`** (**applied to prod 2026-12-21**, MCP name `tournaments`; verified: column, RLS on, 4 policies, 4 functions, `anon` can't execute): `tournaments` table (RLS: members read, creator writes), `rounds.tournament_id`, `is_tournament_member`, `lookup_tournament(code)`, `set_round_tournament(round, code)` (round creator only), `get_tournament_board(t)` (members only; rounds without join codes, non-ghost players, scores).
- QA: mock RPCs in `tests/qa/fixtures.ts`, journey "tournament: start one…". Full QA 133/133. Maestro coverage lists both routes as browser-QA only for now.
- **Version 3.6** (3.5 approved and live 2026-12-16; `main` is already 3.6 after the Watch merge, PR #49).
- Checks after merging `main` (Watch app): 1744 unit + 3 page, typecheck 133, lint 0 errors, Watch bundle up to date, QA 133/133.
- **Not done:** native Maestro flow; entry fees are tracked, not collected; AI builder "tournament" wording + plan-round redeploy; tournament push notifications.

Phase P3.32 (React Native migration, in progress) — 2026-12-21, on `claude/friendly-davinci-nu41nj`:
- **Decision (owner, 2026-12-21):** move the iPhone app from the Capacitor web view to **React Native (Expo SDK 58, RN 0.88)**, not Swift: same TypeScript money engine, Android kept. Comparison: artifact "MATCH: React Native vs Swift" (https://claude.ai/artifact/9RXXZUss6SpMPbPC3rX9br). Top priority; Claude writes all the code, run as an agent team with this session orchestrating.
- **`native/`** (Expo app, bundle id `dev.matchgolf.app`, scheme `matchgolf`). `metro.config.js` resolves `@/…` to `../src` **read-only**, with web-only modules shimmed (`@/lib/logger` → `native/src/shims/logger.ts`); `tsconfig.json` paths mirror it, so bun runs the same imports. `native/src/engine/index.ts` re-exports the engine (`computeRoundMoney`, `formatMoney`, transformers, `resumeHole`).
- **Gate passed:** `native/src/engine/goldenRounds.ts` (the 10 golden rounds of `roundMoney.golden.test.ts`, keep in step) → `bun native/scripts/check-engine.ts` 10/10; also an in-app engine-check screen so it runs under Hermes on a phone. `npx expo export --platform ios` compiles to Hermes bytecode (1.7 MB).
- **Contracts:** `native/src/data/contracts.ts` (`UseRound`, `RoundData`, `AuthState`, `RoundSummary`) between the data layer and screens; `native/src/theme/tokens.ts` (Fairway Day).
- **Rule for every session:** new logic goes in pure `src/lib` modules (not components or hooks) so both apps share it. Other MATCH sessions were told on 2026-12-21.
- `npx tsc --noEmit` in `native/` reports one pre-existing web error (`src/lib/houseGame/engine.ts:127`).
- **Wave 1 merged** (draft PR #64), all four agents (Opus: data, scorecard; Sonnet: shell/UI, CI):
  - `native/src/data/`: `AuthProvider`/`useAuth` (email + Apple with nonce; Apple name → `profiles.full_name` when null; 6 s launch grace; 15 s `/auth/v1/` timeout via `makeAuthTimeoutFetch` in `native/src/supabase.ts`), `useRound` (web queries + transformers + `withWolfResults`, realtime with unique channels, optimistic `setScore` → AsyncStorage queue first, upsert on `player_id,hole_number`, clear = delete scoped to round, replay on NetInfo reconnect + foreground, 42501 dropped, cached round with `stale`), `useRoundList`. Pure helpers tested (`bun test ./src` in `native/`: 13).
  - `native/src/app/` (Expo Router): `(tabs)/index`, `round/[id]` (`/round/demo` = offline QA foursome, else `useRound`), `engine-check`, `sign-in` (placeholder), `dev/ui`. `native/src/ui/` kit (Sora, Button, HeroCard, ScoreMark, Money, Stepper, Sheet…), tokens only.
  - `native/src/features/scorecard/`: screen + pure `model.ts` (money strip = `computeRoundMoney` through `liveMoneyThroughHole`; tests incl. Sam +$22 final). Hides steppers when `!canScore`.
  - `.github/workflows/native.yml`: Linux (golden rounds, tsc allowing only the known error, iOS export) + macOS-15/Xcode 26.3 (prebuild with fake-backend URL, unsigned **Release** simulator build, Maestro `native/.maestro`). `native/eas.json`. Plan + switch blockers: `docs/native-migration.md`.
- **CI (2026-12-21):** the first macOS run failed compiling Expo 58's `ExpoModulesJSI` (Swift 6 mode, "sending 'slot' risks causing data races") under Xcode 26.3, so `native.yml` runs on `macos-26` with the newest stable Xcode. The Capacitor app and watch stay on 26.3 until the switch. The old app's Maestro job fails the same way on every branch (5–14 of 23 flows; "Build my game" since before PR #49), not because of this PR.
- **Wave 2 (in progress):** sign-in + Home merged (`features/auth/` SignInScreen, AuthGate with public paths `/sign-in`, `/engine-check`, `/round/demo`, `/dev/*`; `features/home/` on `useRoundList`, testIDs for flows 02/03). RevenueCat merged (`react-native-purchases` 12.4, `services/purchases.ts` → `sync-subscription`, `features/subscription/` SubscriptionProvider mounted in `ui/Providers`, `usePaywall().open()`, PaywallSheet with prices beside the CTA; model constants copied from web, keep in step). Not yet tried on a device; paywall triggers in features still to wire. Scorecard merged: kit components, clear a score, first + on an empty hole = par (matches tournaments v2), Finish round (scorekeepers, `data/finishRound.ts`, keep in step with web), Wolf pick bar (`wolfModel.ts`, saved via `saveGames` → `set_round_games`), money strip pinned above the CTA; `UseRound` gained `finishRound`/`saveGames`. Push merged: `send-push` talks to APNs directly, so native saves the raw APNs token (`getDevicePushTokenAsync`) into `device_tokens` (upsert on token); `services/push.ts`, tap routing (`features/push/routes.ts`), `NotificationSettings` (keys copied from `useProfile`, keep in step); `PushBridge` in `ui/Providers`; sign-out removes the token first. Android push needs FCM (send-push is APNs only). Watch bridge merged: Expo module `native/modules/watch-bridge` (WatchSessionHub ported unchanged, activated by an AppDelegate subscriber), `native/src/watch/useWatchPairing` (mounted in `ui/Providers`, shared logic from `@/lib/watchBridge` through shims for `@capacitor/core` and the web Supabase client), config plugin `native/plugins/withWatchApp.js` (MatchWatch target from `../../ios/App/MatchWatch` in place, Embed Watch Content before CocoaPods phases, versions from app.json; `--check` mode). Checked on Linux only (prebuild output inspected, `swiftc -parse`); macOS build, signing and pairing on hardware not tried.
- **Wave 3:** Wolf demo round `/round/demo-wolf` (public) + Maestro flows 04 wolf pick, 05 clear score, 06 finish round (fake backend records `rpc/*` POSTs and returns `[]`). `react-native-purchases` pinned to **11.1.1**: 12.x needs PurchasesHybridCommon 21.x, which isn't on CocoaPods trunk (pod install fails). Profile tab merged (`features/profile/`: name/handicap/phone autosave, friend code share, plan card → paywall / manage / restore / redeem, NotificationSettings, sign out, typed-DELETE account deletion via `delete-account`; home course set needs course search). Results merged: `/round/[id]/complete` (`features/results/`: winner, settle-up who pays who via `computeRoundMoney` + `splitGhostMoney`, standings, money per game, share text; demo settles Sam +$22); scorecard routes there after Finish or when the round is complete (`?card=1` shows the card). Not yet: image share, add to group tab, house game / junk sections, a results Maestro flow.
- **First native build on CI passed (2026-12-21, fcfbc8b):** macos-26 / Xcode 26.6 built the app and it launched to the real sign-in screen, but 6/6 flows failed behind iOS's "Open in MATCH?" prompt for `matchgolf://` links (a SpringBoard alert that survives `clearState`). Flows now tap Open via `native/.maestro/subflows/accept-open-link.yaml`.
- **Wave 4 (started 2026-12-22):** say it and play + `data/createRound.ts` + push permission after the first round (Opus); tournament screens (Sonnet); results extras (group tab, house game, junk, image share) + paywall triggers (Sonnet); Sentry RN + PostHog (Sonnet). Next: manual round setup (`/new-round`).
- **Wave 4, error tracking + analytics:** `native/src/services/sentry.ts` (no-op without `EXPO_PUBLIC_SENTRY_DSN`; `logger.error` reports in release; route `ErrorBoundary`; `plugins/withSentry.js` uploads maps only with `SENTRY_AUTH_TOKEN`/`ORG`/`PROJECT`) and `services/analytics.ts` (PostHog, same event names, ids only, off in dev and against a local backend; `@/lib/posthog` shimmed). Fires `user_signed_up`, `round_hole_scored`, `subscription_started`/`restored`; round creation must call `trackRoundCreated`. Native macOS build with these SDKs not yet run.
- **Wave 4 merged (2026-12-22):** tournaments (`features/tournament`, `data/tournament.ts`, Maestro 08); Sentry RN + PostHog (`services/sentry.ts`, `analytics.ts`; no-op without `EXPO_PUBLIC_SENTRY_DSN`, PostHog off in dev/local backend; ids and counts only); results extras (ghost pot, house game, custom rules, junk, add to group tab, image share via view-shot + expo-sharing, Maestro 09; no new paywall triggers since the web doesn't gate these); say it and play (`/play`, `data/createRound.ts` + `createRoundRows.ts`, push permission after the first round, Home "Say the round" card, Maestro 07). Metro now also watches `supabase/functions/_shared` (roundPlan imports the golf catalogue). Not yet: `trackRoundCreated` call in createRound, `round.createdBy` in native `useRound`, team picker / Game Builder fixes, voice input, manual setup.
- **Wave 5 (started 2026-12-22):** manual setup `/new-round` + paywall triggers + `round_created` + `createdBy` (Opus); Social tab: friends, feed, groups, public profile, report/block (Sonnet); join by code + seat claim, invite sheet, leaderboard, watch party (Sonnet); voice input/scoring + Stats tab, rounds list, dashboard (Opus).
- **Wave 5 merged so far:** manual setup `/new-round` (`features/setup/`: course → players → games via shared `buildGamesFromToggles`, player-count gates, paywall on Pro games / skins carryover / 5th player, `createRound` + `trackRoundCreated` on both setup paths, Home "Set up by hand", Maestro 10); native `useRound` sets `round.createdBy`. Not in setup: house games, saved formats, best-ball team choice, mixed tees.
- **Wave 5 merged (rest):** Social tab (`features/social/`: friends, requests, search incl. phone suffix match, feed paged, groups + read-only tab, public profile, report/block; Maestro 11); join by code + seat claim + host invite sheet + live leaderboard + watch party (`features/join|leaderboard|watch-party`, `data/moderation.ts`, Maestro 12, 13); voice (`expo-audio` → `speech-to-text`, mic on `/play`, scorecard voice scoring with confirm sheet) + Stats tab, `/rounds`, finished-round dashboard (Maestro 14). Push taps now open social/groups/profile/tournament. Two report/block modules exist (`data/moderation.ts` and `features/social/moderation.ts`): merge them. Tabs: Home, Stats, Social, Profile. 116 native unit tests.
- **Wave 6 (started 2026-12-22):** AI Game Builder: house games + saved formats, `/play` Game Builder fixes (Opus); onboarding + landing + legal pages (Sonnet); scorecard parity: side bets, auto-press, game settings, money breakdown, offline banner (Opus); one moderation module + round chat/comments/reactions (Sonnet).
- **Wave 7 (started 2026-12-22, alongside wave 6):** groups (create/edit, tab settle-up), contacts friend-add, season leaderboard (Sonnet); QR scan/show, round-invite push, deep links (Sonnet); manual setup gaps: teams, team match options, mixed tees, all game toggles, `/play` team picker (Opus); native Maestro coverage map, CI log readability, parity table in `docs/native-migration.md` (Sonnet).
- **Wave 8 (started 2026-12-22, alongside waves 6-7):** native TestFlight path (dispatch-only `native-testflight.yml`, new fastlane lane, iOS config parity check; Opus); Android build CI + FCM push client + FCM in `send-push` (code only, not deployed; Sonnet); Profile/dashboard/results parity (Sonnet).
- **Wave 9 (started 2026-12-22, alongside waves 6-8):** read-only bug review of `native/src` against web (Opus); unit tests for the native data and services layer, new test files only (Sonnet). Kept small: the screens left are already being edited by waves 6-8.
- **Wave 7 coverage merged:** `native/.maestro/coverage.json` + `native/src/maestroCoverage.test.ts` (every route file under `native/src/app/` needs flows or a written reason; flow names unique, files start with two digits), flows run in filename-number order (`native/scripts/maestro-order.ts` writes a gitignored `config.yaml`), `bun test ./src` in `native.yml`, macOS job limit 90 min, parity table + switch blockers in `docs/native-migration.md`. Switch notes found: `app.json` version 1.0.0 and no `ITSAppUsesNonExemptEncryption`; users will likely sign in again and unsynced web-storage scores won't carry over (untested).
- **Wave 6, scorecard parity (native):** side bets sheet (`PropBetSheet`, writes `prop_bets` like web, snake "Who 3-putted?", Pro bets open the paywall), Nassau auto-press (creator's phone only, 23505 = done) + house-game birdie press (`presses.ts`), game settings + second scorekeeper (`GameSettingsSheet`, `saveGames` / `rounds.scorekeeper_ids`), money breakdown by player or game (games with no money hidden), app-wide `ui/OfflineBanner` (NetInfo + queued count across rounds), score pushes (ace/eagle/score entered for you) and the match-over push to friends after Finish (`notifications.ts`, ports of `scoreSideEffects` / `roundCompletionNotifier`: those import Capacitor push code). Pure modules in `features/scorecard/` (`sideBets`, `presses`, `notifications`, `settings`, `breakdown`; keep in step with web), writes in `roundWrites.ts`, wiring in `useScorecardExtras.ts`. Maestro 18 (not run yet). Not live across phones: another phone's new side bets/presses show after the next round reload (`useRound` doesn't subscribe to `prop_bets`/`presses`). 134 native unit tests.
- **Wave 6, scorecard parity (native):** side bets sheet (`PropBetSheet`, writes `prop_bets` like web, snake "Who 3-putted?", Pro bets open the paywall), Nassau auto-press (creator's phone only, 23505 = done) + house-game birdie press (`presses.ts`), game settings + second scorekeeper (`GameSettingsSheet`, `saveGames` / `rounds.scorekeeper_ids`), money breakdown by player or game (games with no money hidden), app-wide `ui/OfflineBanner` (NetInfo + queued count across rounds), score pushes (ace/eagle/score entered for you) and the match-over push to friends after Finish (`notifications.ts`, ports of `scoreSideEffects` / `roundCompletionNotifier`: those import Capacitor push code). Pure modules in `features/scorecard/` (`sideBets`, `presses`, `notifications`, `settings`, `breakdown`; keep in step with web), writes in `roundWrites.ts`, wiring in `useScorecardExtras.ts`. Maestro 18 (not run yet). Not live across phones: another phone's new side bets/presses show after the next round reload (`useRound` doesn't subscribe to `prop_bets`/`presses`). 128 native unit tests.
- **Waves 6-9 merged (2026-12-22):** every wave 6-9 agent's work is on the branch: AI Game Builder (`features/builder`, `/my-formats/*`, group house game), onboarding + landing + legal screens, scorecard parity (side bets, auto-press + birdie press, game settings, breakdown, app-wide offline banner, score/finish pushes), one moderation module + round chat/comments/reactions + scheduling, groups + tab settle-up + contacts + season leaderboard, QR scan/show + `matchgolf://` routing + teed-off push, setup gaps (best-ball teams, mixed tees, handicap mode, back nine, net/gross, blind wolf, `/play` team picker), Profile/dashboard/results parity, native TestFlight path (`native-testflight.yml`, dispatch only, `native_beta` lane, `app.json` 3.7, config parity check, `expo-audio` background mode off), data-layer tests. Android/FCM agent still running. Checks: tsc known error only, **250 native tests**, 10/10 golden rounds, export OK. Nothing run on a simulator or device; flows 15-23 never run.
  - **Open bugs from the wave 9 review (verified by reading code, not fixed yet):** a score tapped while a flush is running waits for the next trigger, so Finish round can finalise without it; one permanently failing queued score (e.g. 23503) blocks the round's queue forever; a 42501 after a lost session drops real scores silently; queued scores only sync while that round's screen is open (the offline banner counts all rounds but nothing replays them); `useRound` has no realtime for `presses`/`prop_bets`; RevenueCat `logIn` failure leaves the previous user; Android tokens saved before `send-push` supports FCM.
  - **Web money bug FIXED (2026-12-22):** group-tab settlements were applied with the wrong sign (payer `totalSettledOut -= amount`, receiver `+= amount`), so settling doubles a debt. Fixed with pure `netBalanceOf()` in `useGroupLedger.ts` (paid debts move toward zero) + 3 tests in `useGroupLedger.test.ts`; stored settlement rows were always right, so every existing tab shows correctly once the fix ships. Ships with the next web/Capacitor build (not on `main` yet).
  - Two friend-QR entry points on the Friends tab (`FriendQrActions` from the QR agent and `FriendTools` from the groups agent): pick one.
- **First native flows passed (2026-12-22, run 51061192536 on 5cec68d):** 3/6: sign-in, score entry (saved to the fake backend) and clear score. The 3 failures (Wolf demo, engine check, finish round) were all iOS's "Open in MATCH?" prompt appearing after the subflow's check; `subflows/accept-open-link.yaml` now waits up to 8 s for it, taps Open and brings MATCH forward (`launchApp stopApp: false`), 83534cd.
- **Wave 10 (started 2026-12-22):** fix the wave 9 review bugs: offline queue + Finish round waits for pending scores + app-wide replay + realtime for presses/prop bets (Opus); app and scorecard tours once ever, big-settlement push, one friend-QR path, Support FAQ copy (Sonnet); RevenueCat identity, `verified: false` handling, speech header encoding, Android push gate, cached-round dates (Sonnet). Android/FCM agent (wave 8) still running.
- **Android merged (wave 8):** Android config + `native-android.yml` (assembleRelease on ubuntu, never run on CI; built locally, 39 MB APK), adaptive icon, blocked extra permissions, Android 13 push-permission fix, FCM token saving, `send-push/fcm.ts` (FCM HTTP v1, skipped without `FCM_SERVICE_ACCOUNT`) and `weekly-recap` iOS-only tokens: **code only, not deployed**. Owner steps before any Android user: Firebase project, commit `native/google-services.json`, `FCM_SERVICE_ACCOUNT` secret, deploy `send-push` + `weekly-recap` (the live functions would send FCM tokens to APNs and delete them). Android RevenueCat not built (needs Play Console + `goog_` key). Native iOS icon was the Expo placeholder: now the real app icon (copied from the Capacitor AppIcon-1024).
- **Wave 10 merged (2026-12-22):** all three agents. Queue: one flush per round (`data/queueFlusher.ts`) that keeps going for scores added mid-flush; `classifyFailure()` retries network/401/408/429/5xx and drops other 4xx/23xxx/22xxx with `logger.error`; 42501 dropped only with a signed-in user; Finish round waits and refuses with "N scores still saving"; app-wide flusher (`useQueueFlusher`, every `match:score-queue:*` key on mount, reconnect, foreground); realtime refetch on `presses`/`prop_bets` (needs those tables in the realtime publication: not checked). Purchases: RevenueCat user checked before buy/restore; `verified: false` shows "Your purchase is being confirmed" (Pro still unlocks on the phone via RevenueCat; until `REVENUECAT_SECRET_KEY` is set every purchase shows this). Voice: names folded to ASCII for the `speech-to-text` header (the web sends them unfolded: same bug there). `ANDROID_PUSH_READY = false` gates Android push until `send-push` with FCM is deployed. App + scorecard tours once ever (`features/tutorial/`, flow 24), big-settlement push (once per phone), one friend-QR path, native Support FAQ fixed (web `Support.tsx` still says "+"). Cached rounds revive their dates. Checks: tsc known error only, **282 native tests**, 10/10 golden, export OK.
- **Wave 11 (started 2026-12-22):** refresh the parity table and build the remaining gaps (Home delete round + invite row, review prompt, 404, Profile home course + tee) (Sonnet); switch-day risks: watch target in `native.yml`, whether signed-in users and unsynced scores can carry over from the web view, version/Info.plist parity (Opus); bug review of waves 6-10 with fixes (Opus).
- **Wave 11 review merged:** round chat/comments could post a message twice on a double tap (`singleFlight()` in `round-social/data.ts`, 89696cd). Checked and matching web: group tab signs, add to tab, results extras, scheduling, chat/report tables, builder writes, every deep-link route. Minor, not fixed: two fast taps on a feed reaction can show it off while it's saved on (`FeedSocial.tsx` reads stale rows); Venmo/Cash App settle-ups are recorded when the app opens, unchecked (web does the same).
- **Wave 11 merged (2026-12-22):** Home delete round (creator, confirm), Invite your group row, Friends playing now + Watching live, branded 404, `/play` AI analytics; parity table refreshed (every web route has a native screen; open: counts strip, AI builder tour, sign-in rate limit, format public toggle/clone). `native.yml` now checks the MatchWatch target after prebuild, lists compiler errors and fails unless `MATCH.app/Watch/MatchWatch.app` is built for the watchOS simulator (never run). **Bug fixed:** prebuild wrote version 3.7 / build 1 into Info.plist as fixed values, so every native TestFlight upload would have been build 1; `plugins/withVersionFromBuildSettings.js` points them at build settings and `check-ios-config.ts --prebuilt` fails on fixed values. Existing users: recommendation in `docs/native-migration.md` = accept one sign-in at the switch and ship a last Capacitor build that flushes its score queue; importer helpers `data/legacyImport.ts` behind `LEGACY_IMPORT_ENABLED = false`, no native module. **298 native tests.**
- **Wave 12 (started 2026-12-22):** last parity items (Home counts strip, AI builder tour, sign-in rate limit, format public toggle/clone, feed reaction double tap) (Sonnet); bug review of native data/, Home, Profile, services, plugins and CI (Opus); web fixes found by the port: Support FAQ "+" copy, voice names folded to ASCII (Sonnet).
- **Wave 13 (started 2026-12-22, alongside wave 12):** Maestro flows 25+ for screens without one (Home delete/invite, 404, friends playing now, group tab settle-up, side bets/breakdown) (Sonnet); accessibility pass to the web's zero-findings bar (labels, 44pt, Dynamic Type) in the ui kit and screens wave 12 isn't touching (Sonnet); Android polish: keyboard, back button, insets, iOS-only code paths (Sonnet).
- **Wave 14 (started 2026-12-22, alongside waves 12-13):** last Capacitor build replays the whole offline score queue on launch/resume/reconnect (Opus); switch-day runbook `docs/native-switch-runbook.md` (Sonnet); read-only backend check of what native needs (realtime publication, RLS, RPCs, deployed function versions), gaps written as migration files, not applied (Sonnet).
- **Wave 12 web fixes merged:** web Support FAQ no longer mentions a "+" button ("tap the mic … or tap \"or set up by hand\""); web voice folds player names to ASCII for the `X-Player-Names` header (`src/lib/speechHeaders.ts`, 4 tests). Ship with the next web/Capacitor build.
- **Wave 12 review merged:** Home "thru" counted ghost players' pre-filled scores (fixed, `roundSummary.test.ts`; **web `useAllRoundsList` has the same bug**); queue now decides by code since supabase-js errors carry no status (PGRST30x retry, other PGRST/42xxx drop). Reported, not fixed: Home round list (web and native) can hit the 1,000-row cap with many ghost rounds; tournament live channel has no broadcaster (only the 20 s poll works); empty queue keys never deleted; profile autosave doesn't retry after an error; unblock can be undone by an in-flight load. Not reviewed: plugins, watch bridge, native CI, scripts.
- **Wave 13 flows merged:** Maestro 25 (Home delete + invite), 26 (404), 27 (friends playing / watching, first `/watch/[roundId]` flow), 28 (group tab to Even), 29 (score saves fail with 503 → queued → sent); fixtures `followed`, `scoresDown`. Never run.
- **Switch-day runbook (wave 14, docs only):** `docs/native-switch-runbook.md`. Open before a switch: `native/app.json` must be 3.8+ (`main` shipped 3.7), `native-testflight.yml` passes no Sentry variables, no privacy manifest in `app.json`, native needs iOS 16.4+ (Capacitor 15.0).
- **Switch-day runbook merged:** `docs/native-switch-runbook.md` (pre-flight, last Capacitor release, first native TestFlight, phone + watch test list, What's New / Review notes drafts, rollback, Android). Native `app.json` now **3.8** (`main` is 3.7, in review). Found: `native-testflight.yml` passes no Sentry variables (fixed: now passes `EXPO_PUBLIC_SENTRY_DSN` (or `VITE_SENTRY_DSN`) and `SENTRY_AUTH_TOKEN`/`ORG`/`PROJECT` secrets if set); native needs **iOS 16.4+** vs Capacitor's 15.0 (owner decision); no privacy manifest declared in `app.json` (check what prebuild generates); `ANDROID_PUSH_READY` must flip after `send-push` deploys; `submit-release` always auto-releases.
- **Wave 12, last web differences (native):** Home Active / Watching / Rounds strip (`home-counts`); AI Game Builder tour once ever (`ai_builder`); email sign-in/up limit 10 per 15 min per phone (`features/auth/rateLimit.ts`; note the web code actually allows 5 per email); saved formats have a "Visible to group members" switch, and the group screen assigns one and copies it ("Use this game", Pro) (`features/builder/GroupFormatCard.tsx`); quick reaction taps fixed (`reactionToggler`). Not run on a simulator.
- **Waves 12-14 merged (2026-12-22):** native Home counts strip, AI builder tour, email sign-in limit (10 / 15 min per phone; web code actually uses 5 per email), saved-format visibility + assign to group + copy (on the group screen), reaction taps in order; accessibility pass (Dynamic Type caps, sheets modal for VoiceOver, `ui/SwitchRow`, readable money strip, `native/src/a11y.test.ts` fails on unnamed touchables/inputs); Android polish (keyboard padding on both platforms, `ui/useAndroidBack` in setup/play/join, signed number pad, `WRITE_CONTACTS` blocked, paywall says Pro isn't sold on Android). Web: the whole offline queue replays app-wide on launch/resume/reconnect with native's failure rules (`src/lib/scoreQueueReplay.ts`, single flight). Checks: **315 native tests**, 1757 web unit tests, typecheck 133, QA offline journeys pass.
  - Still open: keyboard avoidance is iPhone-only in sign-in, Profile, home course, delete account and builder; onboarding/profile handicap fields need the signed pad; Android back in onboarding and builder; placeholder contrast and fixed heights on auth/profile/onboarding; notification switch row not tappable. **Public formats are readable by any signed-in user** (`pgf_select_public`) though the switch says "Visible to group members" (owner decision; web same).
- **Wave 14, backend check (read-only):** all tables and RPCs native uses exist in prod. Three gaps, migrations written but **not applied** (`20261223000000` `round_comments` realtime; `…000100` avatar own-folder SELECT, uploads are refused without it on web too; `…000200` push token handover). Deployed `send-push`/`weekly-recap` are behind the repo. Details: `docs/native-migration.md` "Backend for the native app".
- **Open (wave 2 leftovers):** route to results after Finish round; call `requestPushPermission` after the first native round is created; `NotificationSettings` on a Profile screen; paywall triggers; a Wolf demo round + Maestro flow. scorecard uses its local parts (swap to `src/ui`), no finish round (`finish_round` RPC), Wolf picks, clear score, money strip below the fold on SE; watch pairing Expo module + watch-target config plugin; RevenueCat, push, Sentry RN; analytics events. Maestro flows 02/03 need testIDs listed in `docs/native-migration.md`.
- **Wave 4, tournaments (native):** `/tournament/new` + `/tournament/[id]` (`features/tournament/`, `data/tournament.ts` over `@/lib/tournament/api`; private broadcast + 20 s poll + resume), Home row, trophy link on the scorecard, Maestro flow 08 (not run yet; macOS CI only). Not built: v2 `live.ts`/`fetchMyTournaments`, analytics events.
- **Wave 6, round social (native):** one report/block module and blocked-users store, `native/src/data/moderation.ts` (the social copy is gone; keep in step with web `useModeration`). `features/round-social/`: round chat `/round/[id]/chat` (from Upcoming cards and the leaderboard), comments `/round/[id]/comments` and reactions on feed cards, ⋯ report/block on others' posts, and "Schedule a round" on Upcoming (web parity: pending round + tee time + invited friends; web has no RSVP, so none here). Scheduled rounds are left out of native Home's Recent. Maestro 19 (not run; macOS CI only).
- **Wave 7, QR + links + push (native):** `features/qr/` (scan/show join and friend QR codes, expo-camera), `app/+native-intent.ts` + `features/links/deepLinks.ts` (native copy of `routeForDeepLink`, keep in step), `data/roundPush.ts` ("is on the course", "Friends teed off"), Maestro 21 (not run; macOS CI only). Details in `docs/native-migration.md`.
- **Wave 7, groups + friends + season (native):** group edit/delete, running tab with settle-up (`features/groups/`), add from contacts and friend QR (`features/friends/`, adds `expo-contacts`, `qrcode-generator`), season leaderboard + head to head on Stats; Maestro 20 (not run yet). **Web bug found, not fixed:** `useGroupLedger` applies a settlement with the wrong sign (payer goes further down), so "Settle up" on the web doubles balances; native applies it correctly.

- **Wave 6, first run (native):** landing + email sign-up (`features/auth/`; Maestro `sign-in.yaml` now taps `auth-open-signin` first), onboarding once ever (`features/onboarding/`, adds `expo-image-picker`: native rebuild), public legal/support pages (`features/legal/`, copy drift-tested against the web), Maestro 17 (not run yet; macOS CI only). No app tutorial yet.
- **Wave 8, Android:** `app.json` Android config (icon from the iPhone icon, blocked permissions), `app.config.js` (adds `google-services.json` if present), `.github/workflows/native-android.yml` (debug-signed release APK, compile check); FCM tokens registered with `platform: 'android'`; `send-push` sends them via FCM HTTP v1 (`fcm.ts`, secret `FCM_SERVICE_ACCOUNT`) and `weekly-recap` reads iOS tokens only. **Neither function is deployed; deploy both before any Android user** (the live ones delete FCM tokens). No RevenueCat on Android. Owner steps: `docs/native-migration.md` "Android".
- **Wave 10, tours + pushes (native):** app tour (after onboarding, on Home) and scorecard tour (first real live card; not demo or spectating), once ever via `features/tutorial/` + `onboarding/seenStore` (the invite sheet waits for the scorecard tour); Maestro 24 (not run). Big-settlement push on results (`features/results/bigSettlement.ts`, scorekeeper, ±$20, once per round per phone; keep copy in step with web). Friends tab has one Scan + one "My QR code" (`MyCodeSheet`). Native FAQ "start a new round" differs from web on purpose: web `src/pages/Support.tsx` still says to tap a "+" button (to fix).
- **Wave 11, Home + 404 parity (native):** delete a round from Home (creator only, confirm; shared `useMyRoundIds` + `DeleteRoundLink` with `/rounds`), "Invite your group" row (`@/lib/inviteFriends`, `invite_shared`), "Friends playing now" + "Watching live" (`features/home/followed.ts`, pure, mirrors `useFriendActivity`/`useSpectatorRounds`: keep in step), branded `+not-found`, `ai_round_drafted`/`started`/`fix` events on native `/play`. App Store review prompt, home course and tee preference were already built (waves 6-9). Parity table in `docs/native-migration.md` refreshed: every web route has a native screen. 288 native tests; not run on a simulator or device.
- **Wave 13, Android correctness (native):** keyboard avoidance is `behavior="padding"` on both platforms (edge-to-edge ignores `adjustResize`) and `ui/Sheet` avoids the keyboard; `ui/useAndroidBack` for multi-step screens (setup, `/play` review, seat picker); `ui/keyboards.signedNumberKeyboard`; `WRITE_CONTACTS` blocked; paywall says Pro can't be bought on Android. Not tried on a device or emulator. Still iPhone-only: keyboard avoidance in `EmailForm`, `ProfileScreen`, `HomeCourseField`, `DeleteAccountDialog`, `BuilderScreen`; no Android back step in onboarding or the builder.

- **Wave 13, native accessibility:** kit and feature screens brought to the web's QA bar: Dynamic Type caps on display/score/title and fixed boxes, sheets are modal for VoiceOver and keyboard-avoiding, new `ui/SwitchRow`, money strip and rows spoken with their values, no control nested in a tappable card (group tab), no muted-dash text. `native/src/a11y.test.ts` fails on a touchable without a role or name, or a `TextInput`/`Switch` without a label. Not checked on a simulator or with VoiceOver.

## V2 Feature Status
| Feature | Status | Notes |
|---------|--------|-------|
| Onboarding flow (name/photo/handicap/tees/course) | ✅ Done | `has_onboarded` col, `/onboarding` route, `OnboardingRedirect` in App.tsx; name step is required (P2.13) |
| App tutorial overlay | ✅ Done | `AppTutorial` component, triggered via `location.state.showTutorial`; once ever (`lib/tutorialsSeen.ts`, P3.22) |
| Personal game formats | ✅ Done | `personal_game_formats` table, `usePersonalGameFormats`, `/my-formats/*` routes |
| Push notifications — round invites | ✅ Done | `useCreateSupabaseRound` → `sendPushToProfiles` → `send-push` edge fn |
| Share round results | ✅ Done | Canvas image + native share + SMS/email in `RoundComplete.tsx` |
| 9-hole scoring | ✅ Done | Nassau has `holesInRound` param; Skins auto-adapts; both tested |
| Score conflict resolution | ✅ Done | Last-write-wins upsert on `(player_id, hole_number)`; optimistic + real-time confirm |
| QR lazy loading | ✅ Done | `qrcode.react` lazy-loaded in `FriendCodeQR` and `ShareJoinCodeModal` |
| Offline indicator UX | ✅ Done | `OfflineBanner` in `App.tsx`; shows pending count, syncing state |
| Stats — all-time records | ✅ Done | Best round, best payout, most skins cards in Stats page |
| Stats — scoring trend | ✅ Done | ▲/▼ trend badge on avg score (requires 10+ rounds) |
| Apple Watch app (scores + live money) | ✅ merged (PR #49, 3.6); TestFlight 3.6 (9); not yet submitted to App Review | `ios/App/MatchWatch`, `watch-api`; see P3.25/P3.26 and `docs/apple-watch.md` |
