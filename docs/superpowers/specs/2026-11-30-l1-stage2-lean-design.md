# L1 stage 2 in Lean: box edges, Flex max-width, flex-wrap

Date: 2026-11-30. Extends [ADR-0018](../../adr/0018-coordinate-subset.md) and `models/lean/`.

## Goal

Make the Lean definition of L1 (`models/lean/`) the test oracle for the second stage of the coordinate subset, written
from the CSS specifications and independent of the engine (`packages/veriss/src/layout/`). Three steps, in this order:

1. padding, border and margin on Grid and Flex items
2. `max-width` on Flex items (the full §9.7 freezing loop: min and max violations)
3. `flex-wrap: wrap` (Flex row)

Out of scope: `%` and `calc()`, auto margins, container padding, column flex, Grid auto-placement, text content.

## Decisions

- **Lean is the only reference for stage 2.** The Z3 reference (`models/layout/spec.mjs`) stays at stage 1 and keeps
  its role of checking the engine over the whole width range. Stage 2 is checked as Lean × engine (sampled widths) and
  Lean × Chromium/Firefox/WebKit (e2e).
- **Extend the L1 types in place** (no separate L2). New fields are optional with defaults (0 edges, no max, nowrap),
  under which every stage-1 configuration gives the same boxes as today. One definition, so the existing theorems are
  restated over the extended definition rather than duplicated.
- **The Z3 reference rejects stage-2 fields.** `spec()` throws `OUTSIDE_L1` when a configuration carries any stage-2
  field (margin, padding, border, boxSizing, max, wrap), instead of ignoring it.
- **Generators are split.** `randomGrid` / `randomFlex` stay as they are (stage 1, compared with Z3).
  `randomGrid2` / `randomFlex2` also emit stage-2 fields.

## Configuration (JSON, shared by Lean, the engine adapter and e2e)

Stage-2 additions, all optional:

| Field | Where | Values |
|---|---|---|
| `margin`, `padding`, `border` | Grid and Flex items | `[top, right, bottom, left]` px, each ≥ 0 |
| `boxSizing` | items | `"content-box"` (default) or `"border-box"` |
| `max` | Flex items | px (`max-width`); absent means `none` |
| `wrap` | Flex container | `"nowrap"` (default) or `"wrap"` |
| `alignContent` | Flex container | `"stretch"` (default) or `"flex-start"` (only with `wrap`) |

`width` / `height` / `flex-basis` / `min` / `max` are read per `boxSizing`. The oracle still returns border boxes
relative to the container's content box: `[{x, y, w, h, ok}]` as exact rationals.

## Step 1: padding, border, margin

Lean: a new `L1/Edges.lean` (edges, `boxSizing` conversion between content and border box), used by Grid and Flex. It is not
`L1/Box.lean` because `L1.Box` already names the border-box structure in `Grid.lean`.

- **Grid** (CSS Grid §11, CSS Box Alignment §6): the alignment area is the grid area minus the item's margins.
  `width: auto` with `stretch` fills the area minus margins; the border box never goes below padding + border.
  `start`/`center`/`end` place the margin box in the grid area. `center`/`end` stay in L1 only where the margin box fits.
- **Flex** (§9.2 step 3, §9.7): the flex base size is a content-box size, converted per `boxSizing`. The freezing
  loop compares **outer** sizes (content + padding + border + margin). The min-size floor never goes below
  padding + border. Cross axis: `stretch` fills the line's cross size minus the cross margins.

## Step 2: Flex max-width

- Hypothetical main size = `clamp(min, base, max)`. Where min > max, min wins (CSS 2.1 §10.4).
- §9.7 4.d–e as written: clamp each unfrozen target into `[min, max]`. If the total violation is 0, freeze all. If it
  is positive, freeze the min-violators. If it is negative, freeze the max-violators.
- Replace today's min-only logic (`hypothetical`, `clampFreeze`, the violation sum, the final `max s.target min`) with
  the clamp.

## Step 3: flex-wrap: wrap

- §9.3 line breaking: collect items in order into lines by their outer hypothetical main size. A line always takes at
  least one item. Each line is resolved by the step-2 loop on its own.
- Cross axis (§9.4): a line's cross size is the largest outer hypothetical cross size of its items. `alignContent`
  is `stretch` (lines share the remaining container height equally) or `flex-start`. On overflow, `stretch` falls
  back to `flex-start` (CSS Flexbox §8.4), so lines stack from the top and their positions stay in L1.
- `justify-content` applies per line, as in stage 1.

## Verification

- `tests/lean-oracle.test.mjs`:
  - Keep Lean = Z3 for stage 1.
  - Add Lean = engine with the stage-2 generators. Boxes the engine reports as Unknown are skipped and counted.
    The test fails if every box was Unknown (an empty comparison).
- `e2e/layout-lean.spec.mjs` (new): stage-2 random configurations, Lean boxes against the three browsers within
  0.05px. Skips with the reason when Lean is not built.
- Each step is done test-first:
  - hand-computed unit cases (red)
  - Lean definition (green)
  - random comparisons
  - e2e
- For each step, one deliberately broken oracle (via `L1_ORACLE`) must fail both the engine comparison and e2e. This
  shows the comparisons are not vacuous.
- Lean is not installed in the current environment: installing elan is a prerequisite.

## Proofs (no `sorry`; `#print axioms` stays at `propext`, `Classical.choice`, `Quot.sound`)

- Step 1: `columns_fill` still holds (tracks and gaps fill the width exactly). A stretched item's margin box equals its
  area when the area is at least padding + border + margins.
- Step 2:
  - `resolve_ge_min` becomes `min ≤ size ≤ max` (where min ≤ max).
  - The loop freezes every item within `items.length + 1` rounds.
- Step 3:
  - Breaking into lines neither reorders nor drops items (the lines concatenate to the input).
  - In every line, no item after the first overflows the line.

## Traceability

Every Lean definition keeps a doc comment citing the specification section and step (e.g. `§9.7 4.d`), as today.
ADR-0018 gets a short section stating the stage-2 subset and that Lean is its only reference.
