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
