// Hand-computed stage-2 boxes (docs/superpowers/specs/2026-11-30-l1-stage2-lean-design.md) against the Lean oracle.
// Each expected value is worked out in the comment above its case. Boxes are border boxes relative to the container's
// content box; `ok: false` means only the size is in L1 (its position is not compared).
import test from 'node:test';
import assert from 'node:assert/strict';
import {leanOracle, frac, eqFrac} from '../models/lean/oracle.mjs';

const {skip, run} = leanOracle();
const check = (name, config, W, want) => test(name, {skip}, () => {
  const [got] = run([{config, W}]);
  assert.ok(Array.isArray(got), JSON.stringify(got));
  assert.equal(got.length, want.length);
  want.forEach((b, k) => {
    assert.equal(got[k].ok, b.ok ?? true, `item ${k} ok`);
    for (const key of b.ok === false ? ['w', 'h'] : ['x', 'y', 'w', 'h'])
      assert.ok(eqFrac(frac(got[k][key]), frac(b[key])), `item ${k} ${key}: got ${got[k][key]}, want ${b[key]}`);
  });
});
const outside = (name, config, W, pattern) => test(name, {skip}, () => {
  const [got] = run([{config, W}]);
  assert.match(got.outside ?? '', pattern, JSON.stringify(got));
});

// G1, W = 300. Columns 100px | 1fr (= 200), row 50px.
// i0: area x 0..100, y 0..50; auto + stretch; margin 3 5 7 9, padding 2, border 1 (content-box): pb = 6 per axis.
//   w = max(6, 100 − 9 − 5) = 86, x = 9; h = max(6, 50 − 3 − 7) = 40, y = 3.
// i1: area x 100..300; width 50 content-box + padding 10 left/right → w = 70; end → x = 100 + 200 − 70 = 230.
//   height 20, center → y = (50 − 20) / 2 = 15.
check('grid: stretched item with margins, padding, border; end/center item with padding', {
  display: 'grid', columns: [{px: 100}, {fr: 1}], rows: [{px: 50}], items: [
    {column: [1, 2], row: [1, 2], width: 'auto', height: 'auto', margin: [3, 5, 7, 9], padding: [2, 2, 2, 2], border: [1, 1, 1, 1]},
    {column: [2, 3], row: [1, 2], width: 50, height: 20, justify: 'end', align: 'center', padding: [0, 10, 0, 10]},
  ]}, 300, [{x: 9, y: 3, w: 86, h: 40}, {x: 230, y: 15, w: 70, h: 20}]);

// G2, W = 100. border-box width 4 with padding 3 + 3: the content box cannot go below 0 → w = 6.
// start with margin-left 2 → x = 2. height 10, start → y = 0, h = 10.
check('grid: border-box size smaller than padding + border', {
  display: 'grid', columns: [{px: 100}], rows: [{px: 50}], items: [
    {column: [1, 2], row: [1, 2], width: 4, height: 10, justify: 'start', align: 'start', boxSizing: 'border-box', padding: [0, 3, 0, 3], margin: [0, 0, 0, 2]},
  ]}, 100, [{x: 2, y: 0, w: 6, h: 10}]);

// G3, W = 100. width 90 centered with margins 10 + 10: margin box 110 > area 100 → position outside L1.
check('grid: centered margin box larger than its area is outside L1', {
  display: 'grid', columns: [{px: 100}], rows: [{px: 50}], items: [
    {column: [1, 2], row: [1, 2], width: 90, height: 'auto', justify: 'center', margin: [0, 10, 0, 10]},
  ]}, 100, [{ok: false, w: 90, h: 50}]);

outside('grid: negative margin is outside L1', {
  display: 'grid', columns: [{px: 100}], rows: [{px: 50}], items: [{column: [1, 2], row: [1, 2], margin: [0, -1, 0, 0]}],
}, 100, /negative margin/);

// An auto size with a non-stretch self alignment is fit-content sized in CSS (not stretched): outside L1.
outside('grid: auto width with a non-stretch justify sizes to content (outside L1)', {
  display: 'grid', columns: [{px: 100}], rows: [{px: 50}],
  items: [{column: [1, 2], row: [1, 2], width: 'auto', height: 10, justify: 'end', align: 'start'}],
}, 100, /sizes to content/);

outside('flex: auto height with a non-stretch align sizes to content (outside L1)', {
  display: 'flex', height: 60, items: [{basis: 10, height: 'auto', align: 'center'}],
}, 100, /sizes to content/);

// F1, W = 300, height 60. i0: basis 100 (content-box), grow 1; margin 5 + 5, padding 4 + 4, border 2 + 2 horizontally:
//   outer extra = 10 + 8 + 4 = 22, pb = 12. i1: basis 50, grow 0.
//   Outer hypothetical sum 122 + 50 = 172 < 300 → grow. i1 is inflexible (frozen at 50).
//   Free = 300 − 50 − (100 + 22) = 128 → i0 content 228, border 240, x = 5; outer 250 → i1 x = 250.
check('flex: grow with margins, padding, border (outer sizes in the free space)', {
  display: 'flex', height: 60, items: [
    {basis: 100, grow: 1, shrink: 1, margin: [0, 5, 0, 5], padding: [0, 4, 0, 4], border: [0, 2, 0, 2], height: 'auto'},
    {basis: 50, grow: 0, shrink: 1, height: 'auto'},
  ]}, 300, [{x: 5, y: 0, w: 240, h: 60}, {x: 250, y: 0, w: 50, h: 60}]);

// F2, W = 100. i0: basis 80 border-box, padding 10 + 10 → content base 60, extra 20. i1: basis 80 content-box.
//   Outer sum 160 > 100 → shrink; free −60. Scaled shrink factors use the inner (content) base: 60 and 80 (sum 140).
//   i0 content 60 − 60·60/140 = 240/7 → border 380/7. i1 80 − 60·80/140 = 320/7, x = 380/7.
check('flex: shrink scales by the content-box base size', {
  display: 'flex', height: 60, items: [
    {basis: 80, shrink: 1, boxSizing: 'border-box', padding: [0, 10, 0, 10], height: 'auto'},
    {basis: 80, shrink: 1, height: 'auto'},
  ]}, 100, [{x: 0, y: 0, w: '380/7', h: 60}, {x: '380/7', y: 0, w: '320/7', h: 60}]);

// F3, W = 100, height 60. i0: basis 10, height 20 content-box, padding 5 top/bottom → h 30; margin 3 top, 7 bottom;
//   flex-end → y = 60 − 7 − 30 = 23. i1: basis 10, height 20, margin-top 10, center → outer 30, y = (60 − 30)/2 + 10 = 25.
check('flex: cross-axis margins and padding', {
  display: 'flex', height: 60, items: [
    {basis: 10, grow: 0, height: 20, align: 'flex-end', padding: [5, 0, 5, 0], margin: [3, 0, 7, 0]},
    {basis: 10, grow: 0, height: 20, align: 'center', margin: [10, 0, 0, 0]},
  ]}, 100, [{x: 0, y: 23, w: 10, h: 30}, {x: 10, y: 25, w: 10, h: 20}]);

// M1, W = 400. i0: basis 100, grow 1, max 150. i1: basis 50, grow 1. Grow, free 250.
//   Round 1: i0 → 225, clamped to 150 (violation −75); i1 → 175. Total < 0 → freeze i0 at 150.
//   Round 2: remaining 400 − 150 − 50 = 200 → i1 250. Sizes 150, 250.
check('flex: a max violation freezes the item and the rest grows', {
  display: 'flex', height: 60, items: [{basis: 100, grow: 1, max: 150, height: 'auto'}, {basis: 50, grow: 1, height: 'auto'}],
}, 400, [{x: 0, y: 0, w: 150, h: 60}, {x: 150, y: 0, w: 250, h: 60}]);

// M2, W = 100. i0: basis 100, min 80. i1: basis 100, max 60 → hypothetical 60. Outer hypothetical sum 160 > 100 → shrink.
//   i1's base 100 is not below its hypothetical 60, so it is not inflexible. Free 100 − 200 = −100, scaled 100 + 100.
//   Round 1: both → 50. i0 clamps to 80 (+30), i1 stays 50 (≤ 60). Total > 0 → freeze i0 at 80.
//   Round 2: remaining 100 − 80 − 100 = −80 → i1 100 − 80 = 20. Sizes 80, 20.
check('flex: a positive total violation freezes only the min violators', {
  display: 'flex', height: 60, items: [{basis: 100, shrink: 1, min: 80, height: 'auto'}, {basis: 100, shrink: 1, max: 60, height: 'auto'}],
}, 100, [{x: 0, y: 0, w: 80, h: 60}, {x: 80, y: 0, w: 20, h: 60}]);

// M3, W = 300. basis 50, min 100, max 70: min wins over max (CSS 2.1 §10.4) → hypothetical 100; grow 0 → 100.
check('flex: min-width wins over a smaller max-width', {
  display: 'flex', height: 60, items: [{basis: 50, grow: 0, min: 100, max: 70, height: 'auto'}],
}, 300, [{x: 0, y: 0, w: 100, h: 60}]);

// M4, W = 100. Three items basis 100, shrink 1; i0 max 20, i1 min 36. Round 1: each 100 - 200/3 = 33 1/3; i0 clamps to 20
// (-13 1/3), i1 to 36 (+2 2/3); total violation < 0 → freeze only the max violator i0 at 20. Round 2: remaining
// 100 - 20 - 200 = -120 → i1 and i2 get 100 - 60 = 40 each (i1 no longer violates its min). (Freezing every clamped item would give 20, 36, 44.)
check('flex: a negative total violation freezes only the max violators; the min violator is recomputed', {
  display: 'flex', height: 60, items: [
    {basis: 100, shrink: 1, max: 20, height: 'auto'}, {basis: 100, shrink: 1, min: 36, height: 'auto'}, {basis: 100, shrink: 1, height: 'auto'}],
}, 100, [{x: 0, y: 0, w: 20, h: 60}, {x: 20, y: 0, w: 40, h: 60}, {x: 60, y: 0, w: 40, h: 60}]);

// M5, W = 340. Hypothetical 150 (max) + 200 = 350 > 340 → shrink. Targets 200 - 30 = 170 each; i0 clamps to 150 (-20) → freeze.
// Round 2: remaining 340 - 150 - 200 = -10 → i1 = 190.
check('flex: a max binds while shrinking', {
  display: 'flex', height: 60, items: [{basis: 200, shrink: 1, max: 150, height: 'auto'}, {basis: 200, shrink: 1, height: 'auto'}],
}, 340, [{x: 0, y: 0, w: 150, h: 60}, {x: 150, y: 0, w: 190, h: 60}]);

// M6, W = 160. Hypothetical 100 + 50 (min) = 150 < 160 → grow, free space 60 → 45 / 15 → 145 / 15. Violations -25 (max 120) / +35 (min 50),
// total +10 > 0 → freeze only the min violator i1 at 50. Round 2: remaining 160 - 50 - 100 = 10 → i0 = 110.
check('flex: mixed violations with a positive total freeze only the min violators', {
  display: 'flex', height: 60, items: [{basis: 100, grow: 3, max: 120, height: 'auto'}, {basis: 0, grow: 1, min: 50, height: 'auto'}],
}, 160, [{x: 0, y: 0, w: 110, h: 60}, {x: 110, y: 0, w: 50, h: 60}]);

outside('flex: a negative max-width is outside L1', {
  display: 'flex', height: 60, items: [{basis: 100, grow: 1, max: -10, height: 'auto'}],
}, 150, /negative/);

outside('flex: a negative min-width is outside L1', {
  display: 'flex', height: 60, items: [{basis: 100, grow: 1, min: -5, height: 'auto'}],
}, 150, /negative/);

outside('flex: a string max-width (auto) is outside L1', {
  display: 'flex', height: 60, items: [{basis: 100, grow: 1, max: 'auto', height: 'auto'}],
}, 150, /max/);

outside('flex: a negative flex-basis is outside L1', {
  display: 'flex', height: 60, items: [{basis: -10, grow: 1, height: 'auto'}],
}, 150, /negative/);

// R1, W = 250, height 200, wrap, align-content flex-start, gap 10. Three items, basis 100, grow 1, heights 40, 30, 50.
//   Lines: 100; 100 + 10 + 100 = 210 ≤ 250; 210 + 10 + 100 > 250 → [i0, i1], [i2].
//   Line 1: inner 250 − 10 = 240, free 40 → 120 each, x 0 and 130; cross = max(40, 30) = 40.
//   Line 2: i2 grows to 250, y = 40.
const wrapItems = h => [{basis: 100, grow: 1, height: 40}, {basis: 100, grow: 1, height: h}, {basis: 100, grow: 1, height: 50}];
check('flex wrap: lines by outer hypothetical sizes with gaps; align-content flex-start', {
  display: 'flex', height: 200, gap: 10, wrap: 'wrap', alignContent: 'flex-start', items: wrapItems(30),
}, 250, [{x: 0, y: 0, w: 120, h: 40}, {x: 130, y: 0, w: 120, h: 30}, {x: 0, y: 40, w: 250, h: 50}]);

// R2: as R1 with i1 height auto (stretch) and align-content stretch. Line cross sizes 40 (i1's hypothetical is 0) and 50;
//   the remaining 200 − 90 = 110 goes 55 to each line → 95 and 105; line 2 starts at 95. i1 stretches to 95.
check('flex wrap: align-content stretch shares the remaining height; items stretch to their line', {
  display: 'flex', height: 200, gap: 10, wrap: 'wrap', alignContent: 'stretch', items: wrapItems('auto'),
}, 250, [{x: 0, y: 0, w: 120, h: 40}, {x: 130, y: 0, w: 120, h: 95}, {x: 0, y: 95, w: 250, h: 50}]);

// R3, W = 50: an item larger than the line takes a line by itself (§9.3: a line holds at least one item).
check('flex wrap: an item wider than the container takes its own line', {
  display: 'flex', height: 100, wrap: 'wrap', alignContent: 'flex-start',
  items: [{basis: 100, shrink: 0, height: 10}, {basis: 100, shrink: 0, height: 10}],
}, 50, [{x: 0, y: 0, w: 100, h: 10}, {x: 0, y: 10, w: 100, h: 10}]);
