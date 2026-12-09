# Round-plan evals

Checks that "say it and play" understands golf the way golfers say it.

## Pieces

| File | What it is |
|---|---|
| `supabase/functions/_shared/golfGames.ts` | Grounding catalogue: 67 games and bets (30 played directly, 1 as an equivalent, 4 in the Game Builder, 14 side bets, 18 not set up) plus 12 round terms (playing for a beer, house rules, limits, not golf, "the usual") with aliases, rules, money and whether the app plays them (`yes`, `as` an equivalent, `builder`, `side`, `no`). The AI prompt's glossary is generated from it. |
| `supabase/functions/_shared/planRoundPrompt.ts` | The plan-round prompt and JSON schema, shared by the edge function and this eval. |
| `cases.ts` | 108 sentences golfers say (plus the edge cases below), each with what must be understood (`expect`), what the app must set up (`engine`, including money on a short card) and whether only the AI can do it (`aiOnly`). |
| `edgeCases.ts`, `edgeCasesMore.ts` | 94 edge cases: not golf, games MATCH doesn't know, side bets, house games, formats and limits, playing for a beer, house rules, conflicts and corrections, vague asks, wrong player counts, odd amounts and handicaps, rambling or shorthand speech. Each says why it isn't set up (`why`, one of `UNSUPPORTED_REASONS`) and, with `draft`, what the review screen offers: the blocking issue, the one-tap fix and whether the round can start after it. |
| `supabase/functions/_shared/customExamples.ts` | Worked custom-game examples shown to the AI; each must resolve and validate (`customExamples.test.ts`). |
| `classifyCases.ts` | Held-out classification set: 62 things to sort into the eleven reasons, mostly worded differently from the catalogue and the prompt ("three-jacks", "a do-over per nine", "crazy golf"), plus 15 ordinary rounds that must flag nothing. Not in `CASES`: **don't tune the prompt against it**. |
| `classify.ts` | Classification report from saved runs: per-reason precision and recall, macro-F1, false alarms on ordinary rounds, blocking (conflict/unclear) recall and precision, not-a-round accuracy and, with `--matrix`, the confusion matrix. |
| `score.ts` | Compares a plan with a case and lists every mismatch in plain words. |
| `run.ts` | Runs the cases through the real model (or the offline parser) and writes a report. |
| `src/lib/roundPlan/evals.test.ts` | The part that runs on every PR (below). |

## On every PR (free, deterministic)

`bun test src/lib` runs `evals.test.ts`:

- **Engine**: each case's expected plan resolves into the right games (team scoring, payout, stakes). A model that understands perfectly is useless if the engine can't play it.
- **Coverage**: every catalogue game has a case; every game the app can't play has a case checking it is flagged, never forced into another game.
- **Review screen** (`draft` in a case): the expected plan goes through `buildDraft` and must show the issue, offer the fix and, after applying `then`, be ready to tee off. This is how the screen's adaptations (swap Vegas for Nines, leave a game out, keep or change an amount) are tested without a model.
- **Offline parser**: the no-signal fallback must keep passing every case it can set up (`LOCAL_BASELINE`; `aiOnly` cases are skipped).
- **Held-out cases** (`novel-*`, at the end of `cases.ts`): custom games built from blocks the prompt's worked examples never show (par 3s double, a three-point game, team medal, worst ball, switching partners at the turn, two medals in one sentence, messy speech). Add new ones here *without* adding them to the prompt, so they keep measuring whether the planner composes rules on its own. Run them with `--repeat=3`: a case that passes once can still be flaky.
- **Custom games** (`src/lib/games/custom`): their own tests compare the engine with the dedicated calculators on random scorecards and check money is zero-sum.

## On demand (live model, costs money)

```bash
ANTHROPIC_API_KEY=... bun evals/round-plan/run.ts            # all cases, ~$1–2
ANTHROPIC_API_KEY=... bun evals/round-plan/run.ts --grep=low  # some cases
ANTHROPIC_API_KEY=... bun evals/round-plan/run.ts --repeat=3  # consistency
bun evals/round-plan/run.ts --local                           # offline parser, free
bun evals/round-plan/run.ts --model=claude-haiku-5-5 --effort=low   # another model
bun evals/round-plan/run.ts --set=classify --repeat=2      # held-out classification set (~$1.20 on Opus)
bun evals/round-plan/classify.ts --matrix evals/round-plan/results/<report>.json   # reason precision/recall
```

Eval spending is capped separately from the app: the eval key belongs to its own Anthropic
workspace with a monthly spend limit (setup below), so a long run stops at the limit instead of
emptying the balance golfers use.

### Eval key setup (once)

1. Anthropic Console → Settings → Workspaces → create a workspace named `Evals` (not the default
   workspace: its spend limit may not cover all usage).
2. Console → Spend limits → Workspace limits → `Evals` → set a monthly spend limit ($25 covers
   about ten full runs of both sets on Opus).
3. Console → API keys → create a key in the `Evals` workspace.
4. Supabase dashboard → Edge Functions → Secrets → add `ANTHROPIC_EVAL_API_KEY` with that key.
   Paste it there only, never into a chat or the repo.

Workspaces probably still draw on the organisation's credit balance, so keep auto-reload on for
the app; the spend limit is what stops evals using it all.

**Without a key here, through its own key:** the `plan-round-eval` edge function runs the
same request as `plan-round` (same prompt, schema and `plan-round/validate.ts` checks) and
returns the plan the app would get. It uses **`ANTHROPIC_EVAL_API_KEY`**, never the app's
`ANTHROPIC_API_KEY`, and answers 503 `not_configured` if that secret is missing or is the
app's key. (On 2026-12-09 eval runs on the shared key emptied the balance and took the app's
AI down.) It is locked by a one-off token: generate one, put its SHA-256 in `TOKEN_SHA256` in
`supabase/functions/plan-round-eval/index.ts`, redeploy, then:

```bash
EVAL_ENDPOINT=https://puqgbsxabcyxrbwwoznn.supabase.co/functions/v1/plan-round-eval \
EVAL_TOKEN=<token> EVAL_APIKEY=<anon key> bun evals/round-plan/run.ts --model=claude-opus-5-5
```

Run it after any change to the prompt, the schema or the catalogue, before deploying `plan-round`.
A schema the API refuses fails every case with a 400 (that is how the "compiled grammar is too
large" outage was found). Reports land in `evals/round-plan/results/` (gitignored).

## Adding a game

1. Add it to `golfGames.ts` with its aliases and an honest `support.status`.
2. Add cases to `cases.ts` (the coverage test fails until you do).
3. If it is decided by the strokes on the card, it is usually a custom game: write it as a preset (`src/lib/games/custom/presets.ts`), add a test with hand-computed money, and (if it has a fixed name) an offline preset in `OFFLINE_PRESETS`. Otherwise: engine support, `PLAN_SCHEMA` fields, resolver.
4. Run the live eval before deploying `plan-round`.

## Last live run (2026-12-09, Opus, effort low, via `plan-round-eval` v9)

- Full suite: **201/202**, p50 2.1 s, ~$1.80 a run. The one miss (`low-total-threesome`, flagged as unclear instead of as the game) passed 5/5 on repeat.
- The 11 cases the last prompt changes touch (conflicts vs spoken corrections, gross and net, two medals, 5-5-10, absurd amounts) pass 3 runs out of 3.
- What the runs changed: amounts and percentages that look wrong are kept and checked on the review screen, not refused; "5-5-10" sets $5 and names the $10 total as a limit; a spoken correction ("five, no wait, ten") is not a conflict; gross and net versions of a game are two custom games.

## Classification check (2026-12-09)

Which model should sort what it can't set up into reasons? Classification happens in the same
structured-output call that reads the players, games and money, so a model is picked for both.
Held-out set (`--set=classify`, 77 cases × 2 runs: 124 labelled items, 30 ordinary rounds,
42 not-a-round checks), via `plan-round-eval`:

| | Reasons right | Macro-F1 | Ordinary rounds flagged | Blocking recall / precision | Not-a-round | p50 / p90 | Main set (202) |
|---|---|---|---|---|---|---|---|
| **Opus 5.5 medium** | **124/124** | **1.00** | 0/30 | 100% / 100% | 42/42 | 2.3 s / 4.6 s | **202/202** |
| Opus 5.5 low | 122/124 | 0.99 | 0/30 | 100% / 100% | 42/42 | 2.1 s / 4.1 s | 201/202 |
| Sonnet 5.5 low | 119/124 | 0.96 | 0/30 | 100% / 100% | 42/42 | 1.4 s / 3.6 s | 197/202 |
| Haiku 5.5 low | 113/124 | 0.92 | 0/30 | 90% / 82% | 38/42 | 1.2 s | 89/92 (P3.10) |
| Offline parser | 6/62 | 0.15 | 0/15 | 10% / 100% | 18/21 | — | 137/140 it can set up |

Main-set latencies are from the 202-case runs; Haiku's main-set score is the older 92-case run.

- **Opus low's only miss** (both runs): "whoever three-jacks last pays the pot" (3-putt slang for
  the snake, a scorecard side bet) read as `in_hole`. Medium gets it.
- **Sonnet**: the same miss, a shootout called an unknown game, a "bet after the drives" game
  called a house rule. On the main set it **dropped five games or settings silently** (a low-total
  team match set up as best ball, the match in "a beer and $5", skins in a net/gross conflict,
  Sixes in a fivesome, a threesome match), which is wrong money that nothing after the model catches.
- **Haiku**: calls an unknown game and the snake `unclear` (blocks tee-off for nothing), sets up
  rounds for disc golf and pickleball, and silently plays "reverse skins" (worst score wins).

Cost per setup is about the same for Opus low and medium (~$0.008: the cached prompt dominates).

**Decision: Opus 5.5 at effort medium, one call.** It was the only configuration with nothing
wrong on either set, for ~0.2 s at p50 and ~0.5 s at p90. `plan-round/index.ts` and `run.ts`
default to medium; it reaches golfers when `plan-round` is deployed with 3.3.
