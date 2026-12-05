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
  ]) assert.equal(run(css, html).status, 'unknown', `${css} ${html}`);
});

test('inline-size containment: a contained box contributes its padding and border (and min-width), not its content', () => {
  // Measured in Chromium, Firefox and WebKit: the column is 0 wide (40px with min-width: 40px), whatever the width.
  for (const [css, width] of [['.p{width:100%;container-type:inline-size}', 0], ['.p{container-type:inline-size}', 0], ['.p{container-type:size;height:10px}', 0],
    ['.p{width:100%;container-type:inline-size;min-width:40px}', 40], ['.p{width:100%;container-type:inline-size;padding:0 6px}', 12], ['.s .a{container-type:inline-size}', 0]]) {
    const r = run(`.s{justify-content:start;width:400px}.p{min-height:3px}${css}`, `<div class="a"><div class="p">${w}</div></div>`);
    known(r);
    assert.deepEqual(rects(r, 500, /^\.[ap]$/), [['.a', 0, width], ['.p', 0, width]], css);
  }
  // contain: inline-size / size / strict size the box as if it were empty: not modeled.
  for (const contain of ['inline-size', 'size', 'strict'])
    assert.equal(run(`.s{justify-content:start;width:400px}.p{contain:${contain}}`, `<div class="a"><div class="p">${w}</div></div>`).status, 'unknown', contain);
});

test('negative em and rem margins on a grid item resolve as px ones do', () => {
  for (const margin of ['-1.5em', '-1.5rem', '-15px']) {
    const r = run(`html{font-size:10px}.s{grid-template-columns:100px 1fr;width:300px;font-size:10px}.s .x{margin:0 ${margin}}`, '<div class="a"></div><div class="a x"></div>');
    known(r);
    assert.deepEqual(rects(r, 500, /^\.a/), [['.a', 0, 100], ['.a.x', 85, 230]], margin);
  }
});

test('a flex or grid button grid item with negative margins stretches as a block does', () => {
  for (const css of ['', '.s .x{display:grid}']) {
    const r = run(`.s{grid-template-columns:100px 1fr;width:400px}.s .x{width:auto;margin:0 -16px}${css}`, `<div class="a"></div><button class="b x">${w}</button>`);
    known(r);
    assert.deepEqual(rects(r, 500, /^\.(?:a|b\.x)$/), [['.a', 0, 100], ['.b.x', 84, 332]], css);
  }
  // A block (or inline-block, blockified) button centres its content vertically, which is not modeled.
  for (const css of ['.s .x{display:block}', '.s .x{display:inline-block}'])
    assert.equal(run(`.s{grid-template-columns:100px 1fr;width:400px}.s .x{width:auto;margin:0 -16px}${css}`, `<div class="a"></div><button class="b x">${w}</button>`).status, 'unknown', css);
});

test('a nested grid column that is not modeled is named as written', () => {
  const r = run('.s{justify-content:start}.n{display:grid;grid-template-columns:auto auto;gap:4px}', `<div class="a"><div class="n">${w}${w}</div></div>`);
  const m = r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message).join('\n');
  assert.doesNotMatch(m, /-isle-/);
});
