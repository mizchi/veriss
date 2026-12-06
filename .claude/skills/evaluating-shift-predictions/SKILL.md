---
name: evaluating-shift-predictions
description: Use when changing veriss's layout-shift analysis (E_LAYOUT_HOVER_SHIFT and the other *_SHIFT findings, scoreBound, sweptBound), when a predicted CLS bound or shift finding looks wrong, or when hunting soundness bugs in shift predictions against Chromium's Layout Instability API (LayoutShift entries, PerformanceObserver layout-shift).
---

# Evaluating shift predictions against LayoutShift

## Overview

veriss claims, per change (a hover, a state), which boxes move and an upper bound of Chromium's layout-shift score. Both claims can be checked in Chromium: a measured move or score outside the prediction is a veriss bug. `tools/shift-eval/` runs that comparison case by case; this skill is the loop that turns its disagreements into fixes.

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
2. **Pick the worst verdict** and take one row from `rows.jsonl`. Shrink its `case` by hand (fewer boxes, round sizes) and re-run it alone: `--cases one.jsonl`, one `{html, css, width, height, target}` per line.
3. **Find the cause by measurement.** Do not guess. In Chromium, read the rectangles before and after and recompute the score each way you suspect. Keep the variant that reproduces the measured score exactly.
4. **Red.** Add a unit test under `packages/veriss/test/` that analyses the shrunk case and asserts the prediction against the measured value, with that value written as a constant and a comment saying where it was measured. Add the case to `e2e/layout-shift-eval.spec.mjs` when the measurement path itself matters.
5. **Fix**, sound side first. Where the model cannot decide, return Unknown: never ok.
6. **Re-sweep** the seeds that found it plus new ones, run `tools/gate.sh`, and record what was measured in `docs/static-check-checklist.md`.

## Measurement pitfalls (already handled in `measure.mjs`; keep them handled)

- **Chromium only.** Firefox and WebKit have no `layout-shift` entries.
- **`el.matches(':hover')` answers false while the `:hover` rules apply.** Whether the hover is held is probed with a custom property added to the browser's CSS only.
- **Transforms are not layout shifts.** Rectangles are read with transforms switched off.
- **`LayoutShift.sources` lists at most five nodes.** The moved set comes from every element's rectangle, not from `sources`.
- **The score uses quantised geometry.** Positions are in 1/64 px, and the impact area uses enclosing integer-pixel rectangles. A bound computed from exact rationals can be exceeded by fractional layouts, such as shrinking flex items.
- **Entries arrive after the frame.** Wait a little after settling before reading them.

## Extending to another kind of change

Add the change to `measure.mjs`, for example a class toggle for a component state or a finished animation. Make `predict.mjs` pick the matching finding codes and their bound (`sweptBound` for animations). Give `cases.mjs` controls that must move nothing.
