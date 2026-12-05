import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// A grid with no explicit columns (grid-template-columns: none, no grid-template-areas) places its row-flowed items
// in one implicit column sized by grid-auto-columns (auto: minmax(auto, auto)). With justify-content: normal that
// column stretches to the container, or to the widest minimum contribution where that is wider (Grid §12.3–12.7).
// Expected values are what Chromium, Firefox and WebKit lay out (e2e/layout-grid-implicit-column.spec.mjs).
const g = 'display:grid;grid-template-columns:minmax(0,1fr);align-content:start';
const w = '<div class="w"><i></i><i></i><i></i></div>'; // min-content 60px, max-content 190px
const run = (css, html) => analyzeHTML(`<html lang="en"><body><div class="s">${html}</div></body></html>`, {name: 'P', css: `*{box-sizing:border-box;margin:0}html,body{${g}}.s{display:grid;gap:10px}.a,.b,.c{height:5px}.c{width:150px}.w{display:flex;flex-wrap:wrap;column-gap:5px}.w i{display:block;width:60px;height:2px}${css}`, viewport: {min: 100, max: 800, height: {min: 600, max: 900}}});
const value = (a, vw) => Number(String(a.coefficient).split('/').reduce((p, c) => p / c)) * vw + Number(String(a.constant).split('/').reduce((p, c) => p / c));
const rects = (r, vw, pattern = /^\.[abc]$/) => r.sizes.filter(s => pattern.test(s.box) && s.rect && s.range.min <= vw && vw <= s.range.max).map(s => [value(s.rect.inlineStart, vw), value(s.rect.inlineSize, vw), value(s.rect.blockStart, vw)]);
const known = r => assert.notEqual(r.status, 'unknown', JSON.stringify(r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message)));

test('no columns: one implicit auto column, stretched to the container', () => {
  const r = run('', `<div class="a">${w}</div><div class="b"></div>`);
  known(r);
  assert.deepEqual(rects(r, 500), [[0, 500, 0], [0, 500, 15]]);
  assert.deepEqual(rects(r, 100), [[0, 100, 0], [0, 100, 15]]);
});

test('no columns: an item wider than the container widens the column (the grid overflows)', () => {
  const r = run('', '<div class="a"></div><div class="c"></div>');
  assert.equal(r.status, 'violated');
  assert.deepEqual(rects(r, 500), [[0, 500, 0], [0, 150, 15]]);
  assert.deepEqual(rects(r, 120), [[0, 150, 0], [0, 150, 15]]);
});

test('no columns, place-items: center: the item is centred in the container', () => {
  const r = run('.s{place-items:center;width:36px;height:36px;padding:0;border:1px solid}.s .a{width:18px;height:18px}', '<div class="a"></div>');
  known(r);
  assert.deepEqual(rects(r, 500), [[9, 18, 9]]);
});

test('no columns, justify-content: start: the column is the max-content width, capped by the container', () => {
  const r = run('.s{justify-content:start}', `<div class="a">${w}</div><div class="b"></div>`);
  known(r);
  assert.deepEqual(rects(r, 500), [[0, 190, 0], [0, 190, 15]]);
  assert.deepEqual(rects(r, 120), [[0, 120, 0], [0, 120, 15]]);
});

test('no columns: what makes more columns, or sizes the implicit one otherwise, stays Unknown', () => {
  for (const css of ['.s{grid-auto-columns:100px}', '.s{grid-auto-flow:column}', '.s .b{grid-column:2}', '.s .b{grid-column:span 2}', '.s{grid-template-areas:"x" "y"}', '.s .b{grid-area:x}'])
    assert.equal(run(css, `<div class="a">${w}</div><div class="b"></div>`).status, 'unknown', css);
  // Text with no measured width: its minimum contribution is not known.
  assert.equal(run('', '<div class="a">text</div>').status, 'unknown');
});

test('a nested grid with no columns contributes its widest item (min- and max-content)', () => {
  // As an item of an auto column: its max-content width (190px) is the column's growth limit.
  const r = run('.s{grid-template-columns:auto 1fr}.s .n{display:grid;row-gap:3px}', `<div class="n"><div class="a">${w}</div><div class="b"></div></div><div class="c"></div>`);
  known(r);
  assert.deepEqual(rects(r, 500, /^\.[ab]$/), [[0, 190, 0], [0, 190, 8]]);
  // An item of the nested grid placed in column 2 adds a column: Unknown.
  assert.equal(run('.s{grid-template-columns:auto 1fr}.s .n{display:grid}.n .b{grid-column:2}', `<div class="n"><div class="a">${w}</div><div class="b"></div></div>`).status, 'unknown');
});

test('a floated grid with no columns is still the float violation, not an Unknown about its column', () => {
  const r = run('.s{float:left}', '<div class="a">text</div>');
  assert.equal(r.status, 'violated');
  assert.ok(r.diagnostics.some(d => d.code === 'E_LAYOUT_FLOAT'));
});
