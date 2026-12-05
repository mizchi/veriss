import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// A percentage width nested in a box whose width comes from its content is cyclic (CSS Sizing 3 §5.2.1): for the
// box's min- and max-content contributions a non-replaced box (a <button> included: it is not compressible) treats it
// as auto, and the percentage resolves against the sized box afterwards. Negative inline margins subtract from a
// block child's or grid item's contribution (the widest one, at least 0, wins).
// Expected values are what Chromium, Firefox and WebKit lay out (e2e/layout-grid-cyclic-percentage.spec.mjs).
const g = 'display:grid;grid-template-columns:minmax(0,1fr);align-content:start';
const w = '<div class="w"><i></i><i></i><i></i></div>'; // min-content 60px, max-content 190px
const button = `<button class="b">${w}</button>`; // padding 0 16px: min-content 92px, max-content 222px
const run = (css, html) => analyzeHTML(`<html lang="en"><body><div class="s">${html}</div></body></html>`, {name: 'P', css: `*{box-sizing:border-box;margin:0}html,body{${g}}.s{display:grid;width:50px}.a{height:5px}.b{display:flex;width:100%;height:5px;padding:0 16px;border:0}.w{display:flex;flex-wrap:wrap;column-gap:5px}.w i{display:block;width:60px;height:2px}${css}`, viewport: {min: 100, max: 800, height: {min: 600, max: 900}}});
const value = (a, vw) => Number(String(a.coefficient).split('/').reduce((p, c) => p / c)) * vw + Number(String(a.constant).split('/').reduce((p, c) => p / c));
const rects = (r, vw, pattern = /^\.[ab]$/) => r.sizes.filter(s => pattern.test(s.box) && s.rect && s.range.min <= vw && vw <= s.range.max).map(s => [s.box, value(s.rect.inlineStart, vw), value(s.rect.inlineSize, vw)]).sort((x, y) => x[0].localeCompare(y[0]));
const known = r => assert.notEqual(r.status, 'unknown', JSON.stringify(r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message)));

test('a width: 100% button in an implicit column\'s item contributes its content\'s min-content width', () => {
  // The column is max(50px, 92px); the button is 100% of the item.
  const r = run('', `<div class="a">${button}</div>`);
  known(r);
  assert.deepEqual(rects(r, 500), [['.a', 0, 92], ['.b', 0, 92]]);
});

test('calc() and other percentages are treated as auto too; the box resolves them afterwards', () => {
  const r = run('.b{width:calc(50% + 10px)}', `<div class="a">${button}</div>`);
  known(r);
  assert.deepEqual(rects(r, 500), [['.a', 0, 92], ['.b', 0, 56]]);
});

test('a percentage-width div with a px max-width is capped as an auto one is', () => {
  const r = run('.b{max-width:70px}', `<div class="a">${button}</div>`);
  known(r);
  assert.deepEqual(rects(r, 500), [['.a', 0, 70], ['.b', 0, 70]]);
});

test('justify-content: start: the column is the max-content contribution', () => {
  const r = run('.s{justify-content:start;width:400px}', `<div class="a">${button}</div>`);
  known(r);
  assert.deepEqual(rects(r, 500), [['.a', 0, 222], ['.b', 0, 222]]);
});

test('negative inline margins subtract from the item\'s minimum contribution', () => {
  // The item contributes 92 − 32 = 60px: the column is 60px, the item 92px wide starting at −16px.
  const r = run('.a{margin:0 -16px}', `<div class="a">${button}</div>`);
  known(r);
  assert.deepEqual(rects(r, 500), [['.a', -16, 92], ['.b', -16, 92]]);
  // More negative than the content: the column is the container's 50px.
  const r2 = run('.a{margin:0 -100px}', `<div class="a">${button}</div>`);
  known(r2);
  assert.deepEqual(rects(r2, 500), [['.a', -100, 250], ['.b', -100, 250]]);
});

test('a negative margin on a nested block child subtracts from its parent\'s min-content width', () => {
  const r = run('.n{margin:0 -16px}', `<div class="a"><div class="n">${button}</div></div>`);
  known(r);
  assert.deepEqual(rects(r, 500), [['.a', 0, 60], ['.b', -16, 92]]);
});

test('a negative inline margin on a stretched grid item of explicit columns widens it from its area', () => {
  const r = run('.s{grid-template-columns:100px 1fr;column-gap:10px;width:300px}.s .x{margin:0 -20px 0 -10px}', '<div class="a"></div><div class="a x"></div>');
  known(r);
  assert.deepEqual(rects(r, 500, /^\.a/), [['.a', 0, 100], ['.a.x', 100, 220]]);
});

test('what is not modeled stays Unknown', () => {
  for (const [css, html] of [
    // Compressible form controls and replaced elements contribute zero for a cyclic percentage (WebKit differs on select).
    ['', '<div class="a"><input style="width:100%"></div>'],
    ['', '<div class="a"><textarea style="width:100%"></textarea></div>'],
    // A percentage min-width resolves against zero: not modeled.
    ['.b{min-width:10%}', `<div class="a">${button}</div>`],
    // The grid item's own percentage width (against its grid area): not modeled here.
    ['.a{width:100%}', `<div class="a">${w}</div>`],
    // A negative margin on a flex item: the flex row's contributions add up, which browsers clamp differently when wrapping.
    ['.f{display:flex}.f .n{margin:0 -16px}', `<div class="a"><div class="f"><div class="n">${w}</div></div></div>`],
    // A negative margin on a grid item that is aligned, sized or replaced.
    ['.a{margin:0 -16px;justify-self:start}', `<div class="a">${w}</div>`],
    ['.a{margin:0 -16px;width:40px}', `<div class="a"></div>`],
    ['.a{margin:0 -16px;max-width:40px}', `<div class="a"></div>`],
    ['.s{direction:rtl}.a{margin:0 -16px}', `<div class="a"></div>`],
    ['.s .b{margin:0 -16px;width:auto}', button],
  ]) assert.equal(run(css, html).status, 'unknown', `${css} ${html}`);
});
