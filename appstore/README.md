# App Store automation

Everything here runs from GitHub Actions with the App Store Connect API key
already saved as repo secrets (`ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`).
Nothing in it builds the app or submits the app for review.

| What | Where it lives | How it ships |
|---|---|---|
| Main product page screenshots | `ios/App/fastlane/screenshots/en-US/` (`NN_iPhone69_NN.png`, `NN_iPadPro13_NN.png`) | Automatically on merge to `main`, or Actions → App Store → `screenshots` |
| Custom Product Pages | `product-pages.json` | Automatically on merge to `main` (as drafts), or Actions → App Store → `product-pages` |
| Page status and links | — | Actions → App Store → `status` |
| Header / search / universal creatives | `docs/appstore/product-page-images/` | By hand in App Store Connect (no API yet) |

## Custom Product Pages

Each page in `product-pages.json` has a name (max 30 characters, shown only to
you), promotional text (max 170), and the screenshot numbers 1–6 in the order
they should appear. The same numbers are used for iPhone and iPad.

- A new name creates a page. A changed page gets a new draft version if the
  current one is live or in review; live pages are never edited in place.
- Pages in App Store Connect that aren't in the file are left alone.
- Pages only go live after App Review. A release run (TestFlight workflow with
  submit_for_review) submits every draft page together with the app. Or tick **submit_pages** when running the
  workflow, or submit from App Store Connect. Apple allows one open review
  submission per app, so this fails while an app version is waiting for review.
- Once approved, each page has its own URL (`status` prints it). Use it in ads,
  or pick the page in Apple Search Ads.

Local check, no key needed: `node scripts/appstore/product-pages.mjs check`.

`"set": "betting"` makes a page use the money-led screenshots in `appstore/screenshots-betting/` (Betting games and
Settle up do) instead of the main listing's. Rebuild either set with `scripts/appstore-capture.cjs` (`SET=betting` for the
money-led one) and `appstore/build.mjs` in the matchplay-marketing repo.

`promotionalText` is optional: leave it out to keep the text already set in App Store Connect (the hand-made MATCH GOLF page does this).

## App description

**`submit-release`** runs three steps: `product-pages.mjs prepare` (opens the version, or creates `app_version` when the last one is live, and attaches `build_number`), `fastlane ci_screenshots` (uploads every screenshot in `ios/App/fastlane/screenshots/en-US`, Apple Watch included, to that version), then `product-pages.mjs submit --with-app`. A merge to `main` that changes screenshots uploads them only if a version is open for editing; otherwise it skips with a notice.

`appstore/description.txt` is the App Store description. `product-pages.mjs submit --with-app` sets it on every language of the version being submitted. Apple only accepts a description change on a version open for editing, so edits go live with the next release. Write paragraphs as single lines: App Store Connect keeps every line break.

## Listing text and featuring nomination

`appstore/listing.json` holds the promotional text, subtitle and keywords. `listing.mjs promo` (App Store task `listing-promo`) sets the promotional text on the live version and any newer one, with no review. The subtitle and keywords go out with the next release via `submit --with-app`. Keywords: comma-separated, no spaces, 100 characters, and no words already in the name or subtitle.

`appstore/nomination.json` is a featuring nomination for Apple's editors. Task `nominate` creates or updates the draft; `nominate-submit` sends it.

## In-App Event

`event/event.json` holds the event text (name ≤30, short description ≤50, long
description ≤120), the badge, the purpose and how many days it runs (default
21, Apple's maximum is 31) and `deepLink`, which Apple requires: the link that
opens the event in the app. `matchgolf://play` opens say-it-and-play; the scheme
is registered from 3.5 on (Info.plist `CFBundleURLTypes`), so an event using it
must go to review with 3.5 or later. The images are `event-card-1920x1080.png` and
`event-details-1080x1920.png`, built from `card.html` / `details.html`.

- `node scripts/appstore/event.mjs check` validates the text, link and image sizes
  (no network; also runs on App Store PRs).
- App Store workflow task `event` creates the event as a draft, or updates the
  draft with the same `referenceName`. It starts a day after it is created (so
  review finishes first) in every territory the app is sold in.
- `event-status` lists the app's events.

Apple allows one open review submission per app, so the draft goes to App
Review with the next `submit-release`, or on its own with `submit-pages` when
no app version is waiting. If the event is incomplete, the run leaves it out
and still submits the rest.
