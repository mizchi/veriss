---
name: evaluating-shift-predictions
description: Use when changing veriss's layout-shift analysis (*_SHIFT findings, scoreBound, sweptBound), when a predicted CLS bound or shift finding looks wrong, or when checking shift predictions against Chromium's Layout Instability API (LayoutShift, PerformanceObserver layout-shift).
---

# Evaluating shift predictions against LayoutShift

## Overview

veriss claims, per change, which boxes move and an upper bound of Chromium's layout-shift score. A measured move or score outside that claim is a veriss bug. `tools/shift-eval/` compares them case by case; this is the loop that turns disagreements into fixes.

## Verdicts (`tools/shift-eval/compare.mjs`), in the order to work on them

| verdict | meaning | action |
|---|---|---|
| `unsound` | a box moved that was not predicted, or the score exceeds `scoreBound` | a soundness bug: fix first |
| `unknown` | the analysis decided nothing for this change | coverage: a candidate to model |
| `imprecise` | a predicted move did not happen | precision: fix if cheap |
| `unstable` | the box moved from under the pointer and lost `:hover`: several changes, not one | not comparable; a candidate check (hover flicker) |
| `ok` | same boxes, score within the bound | — |

## The loop

1. **Sweep.** `node tools/shift-eval/run.mjs --seed 1 --count 200 --out rows.jsonl`, then other seeds. It exits 1 on any `unsound`.
2. **Take a row of the worst verdict** from `rows.jsonl`, shrink its `case` (fewer boxes, round sizes), re-run alone: `--cases one.jsonl` (`{html, css, width, height, target}` per line).
3. **Find the cause by measurement, not guesses.** Read the rectangles before and after in Chromium, recompute the score each way you suspect, keep the one that reproduces the measured value exactly.
4. **Red.** Add a unit test under `packages/veriss/test/` that analyses the shrunk case and asserts the prediction against the measured value, with that value written as a constant and a comment saying where it was measured. Add the case to `e2e/layout-shift-eval.spec.mjs` when the measurement path itself matters.
5. **Fix**, sound side first. Where the model cannot decide, return Unknown: never ok.
6. **Re-sweep** the seeds that found it plus new ones, run `tools/gate.sh`, and record what was measured in `docs/static-check-checklist.md`.

## Measurement pitfalls (already handled in `measure.mjs`; keep them handled)

- **Chromium only.** Firefox and WebKit have no `layout-shift` entries.
- **`el.matches(':hover')` answers false while the `:hover` rules apply.** Whether the hover is held is probed with a custom property added to the browser's CSS only.
- **Transforms are not layout shifts.** Rectangles are read with transforms switched off.
- **`sources` lists at most five nodes**, so the moved set comes from every element's rectangle.
- **The score uses quantised geometry**: 1/64 px positions, enclosing integer-pixel impact rectangles. Exact-rational bounds fail on fractional layouts (shrinking flex items).
- **Entries arrive after the frame**: wait briefly after settling.

## Extending to another kind of change

Add the change to `measure.mjs` (a class toggle, a finished animation), the matching codes and bound to `predict.mjs` (`sweptBound` for animations), and controls that move nothing to `cases.mjs`.
