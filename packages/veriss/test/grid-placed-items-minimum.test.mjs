import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// The columns sized from their items (bare fr, auto, min-content, max-content) take each item's contribution in the
// column the grid places it in (Grid §8.5: items with both lines first, then items locked to a row, then the rest),
// also when it is placed by a named area or by grid-row. Measured in Chromium, Firefox and WebKit
// (e2e/layout-grid-implicit-column.spec.mjs). The content: a wrapping row of three 60px items (min-content 60px,
// max-content 190px).
const base = '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}.s{display:grid;column-gap:10px}'
  + '.w{display:flex;flex-wrap:wrap;column-gap:5px}.w i{display:block;width:60px;height:4px}.f{min-height:4px}';
const w = '<div class="w"><i></i><i></i><i></i></div>';
const run = (css, html, min = 100, max = 400) => analyzeHTML(`<html lang="en"><body><div class="s">${html}</div></body></html>`, {name: 'P', css: base + css, viewport: {min, max, height: {min: 600, max: 900}}});
const value = (a, vw) => Number(String(a.coefficient).split('/').reduce((p, c) => p / c)) * vw + Number(String(a.constant).split('/').reduce((p, c) => p / c));
// The [x, width] of each .f item at vw, in document order.
const holds = (r, w) => (r.minInclusive === false ? w > r.min : w >= r.min) && (r.maxInclusive === false ? w < r.max : w <= r.max);
const items = (r, vw) => r.sizes.filter(s => s.box.startsWith('.f') && s.rect && holds(s.range, vw)).sort((a, b) => a.path.localeCompare(b.path)).map(s => [value(s.rect.inlineStart, vw), value(s.rect.inlineSize, vw)]);
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message);

for (const [name, css, html, expected] of [
  ['an item placed by a named area in a min-content column', ".s{grid-template-areas:'side head' 'side main';grid-template-columns:min-content 1fr;grid-template-rows:10px 10px}.x{grid-area:side}.y{grid-area:head}.z{grid-area:main}",
    `<div class="f x">${w}</div><div class="f y"></div><div class="f z"></div>`, {400: [[0, 60], [70, 330], [70, 330]], 100: [[0, 60], [70, 30], [70, 30]]}],
  ['items placed by named areas out of document order in bare fr columns', ".s{grid-template-areas:'a b';grid-template-columns:1fr 1fr;width:100px}.x{grid-area:b}.y{grid-area:a}",
    `<div class="f x">${w}</div><div class="f y"></div>`, {400: [[40, 60], [0, 30]]}],
  ['an item locked to row 2 in a max-content column', '.s{grid-template-columns:max-content 1fr}.x{grid-row:2}',
    `<div class="f"></div><div class="f"></div><div class="f x">${w}</div>`, {400: [[0, 190], [200, 200], [0, 190]]}],
  ['an item with both lines placed before the auto items', '.s{grid-template-columns:min-content min-content;justify-content:start}.x{grid-row:1;grid-column:2}.b1{width:30px}.b2{width:80px}',
    `<div class="f b1"></div><div class="f x">${w}</div><div class="f b2"></div>`, {400: [[0, 30], [90, 60], [0, 80]]}],
  // An auto item after one placed in column 1 goes to column 2, the cursor being past the placed one.
  ['an auto item after an item placed by grid-column', '.s{grid-template-columns:min-content min-content;justify-content:start;column-gap:0}.a1{grid-column:1;width:50px}.b2{width:100px}',
    '<div class="f a1"></div><div class="f b2"></div>', {400: [[0, 50], [50, 100]]}],
]) test(`the column minimum takes ${name}`, () => {
  const r = run(css, html);
  assert.notEqual(r.status, 'unknown', JSON.stringify(unknowns(r)));
  for (const [vw, at] of Object.entries(expected)) assert.deepEqual(items(r, Number(vw)), at, `${name} at ${vw}px`);
});

test('an item spanning a column sized from its items stays Unknown', () => {
  const r = run(".s{grid-template-areas:'t t' 'a b';grid-template-columns:min-content 1fr}.x{grid-area:t}", `<div class="f x">${w}</div><div class="f"></div><div class="f"></div>`);
  assert.equal(r.status, 'unknown');
  assert.match(unknowns(r)[0], /spanning/);
});

// An item whose styles change across the grid's range (a media query changes its padding): its minimum is taken in each
// part of the range where its styles hold (measured in Chromium, Firefox and WebKit: 108px above 300px, 68px at or
// below, in a 100px + 1fr grid with a 10px gap).
test('the column minimum of an item whose styles change across the range, part by part', () => {
  const css = '.s{grid-template-columns:100px 1fr}.x{padding:0 24px}@media (max-width:300px){.x{padding:0 4px}}';
  const html = `<div class="f"></div><div class="f x">${w}</div>`;
  const r = run(css, html, 150, 500);
  assert.notEqual(r.status, 'unknown', JSON.stringify(unknowns(r)));
  for (const [vw, at] of Object.entries({500: [[0, 100], [110, 390]], 301: [[0, 100], [110, 191]], 300: [[0, 100], [110, 190]], 180: [[0, 100], [110, 70]], 150: [[0, 100], [110, 68]]}))
    assert.deepEqual(items(r, Number(vw)), at, `at ${vw}px`);
  assert.equal(run(css, html, 180, 500).status, 'verified');
});
