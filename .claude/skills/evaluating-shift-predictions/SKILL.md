---
name: evaluating-shift-predictions
description: Use when changing veriss's layout-shift analysis (*_SHIFT findings, scoreBound, sweptBound), when a predicted CLS bound or shift finding looks wrong, or when checking shift predictions against Chromium's Layout Instability API (LayoutShift, PerformanceObserver layout-shift).
---

# Evaluating shift predictions against LayoutShift

## Overview

veriss claims, per change, which boxes move and a bound of Chromium's layout-shift score. A measurement outside that claim is a veriss bug. `tools/shift-eval/` compares them case by case; this loop turns disagreements into fixes.

## Verdicts (`tools/shift-eval/compare.mjs`), in the order to work on them

| verdict | meaning | action |
|---|---|---|
| `unsound` | an unpredicted box moved, or the score exceeds the bound | soundness bug: fix first |
| `unknown` | nothing decided | coverage gap |
| `imprecise` | a predicted move did not happen | fix if cheap |
| `unstable` | the box left the pointer and lost `:hover` | not comparable |
| `ok` | same boxes, score within the bound | — |

## The loop

1. **Sweep.** `node tools/shift-eval/run.mjs --seed 1 --count 200 --out rows.jsonl` (hover) or `node tools/shift-eval/run.mjs --kind animation --jobs 6 --seed 1 --count 200 --out rows.jsonl`, then other seeds. Hover compares `E_LAYOUT_HOVER_SHIFT` with one change; animation compares `E_LAYOUT_ANIMATION_SHIFT` with Chromium's CLS (largest session window). It exits 1 on any `unsound`.
2. **Take a row of the worst verdict** from `rows.jsonl`, shrink its `case` (fewer boxes, round sizes), re-run alone: `--cases one.jsonl` (`{html, css, width, height, target}` per line).
3. **Find the cause by measurement, not guesses.** Read the rectangles before and after in Chromium, recompute the score each way you suspect, keep the one that reproduces the measured value exactly.
4. **Red.** A unit test under `packages/veriss/test/` asserting the prediction against the measured value, written as a constant with where it was measured. Add to `e2e/layout-shift-eval.spec.mjs` when the measurement path matters.
5. **Fix**, sound side first. Where the model cannot decide, return Unknown: never ok.
6. **Re-sweep** old and new seeds, run `tools/gate.sh`, record the measurement in `docs/static-check-checklist.md`. An existing test asserting the old value is a spec change: rewrite it with the new rationale.

## Measurement pitfalls (already handled in `measure.mjs`; keep them handled)

- **Chromium only.** Firefox and WebKit have no `layout-shift` entries.
- **`el.matches(':hover')` answers false while `:hover` rules apply**: a custom property probes it.
- **Transforms are not layout shifts.** Rectangles are read with transforms switched off.
- **`sources` lists at most five nodes**: hover reads every element's rectangle; animation reads `sources` (`partialMoved`), which catches unpredicted moves but cannot show imprecision.
- **A session window starts mid-iteration and frames land late**: it meets each part of an iteration up to `floor(5 / duration) + 2` times.
- **Don't edit the engine while a sweep runs**: each seed's process loads it afresh; stop and restart.
- **The score uses quantised geometry**: 1/64 px positions, enclosing integer-pixel impact rectangles. Exact-rational bounds fail on fractional layouts (shrinking flex items).
- **Entries arrive after the frame**: wait briefly after settling.
- **Chromium counts only boxes that paint**: give test boxes a background, or no entry appears.
- **No doctype means quirks mode**; the analysis models standards mode, so `measure.mjs` adds one.

## Extending to another kind of change

Add the change to `measure.mjs` (e.g. a class toggle for a component state), the matching codes and bound to `predict.mjs`, a generator with controls that move nothing to `cases.mjs`, and the kind to `run.mjs`.
