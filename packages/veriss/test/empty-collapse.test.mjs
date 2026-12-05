import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// An empty block's margins collapse together and with its neighbours' (CSS 2.2 §8.3.1). Between boxes with content it
// is laid out (e2e/layout-empty-collapse.spec.mjs compares the rectangles with three browsers); where the collapsed
// margins reach the container's edge with no padding or border there, they collapse through it: Unknown.
const run = (css, inner, outer = '') => analyzeHTML(`<html lang="en"><body>${outer || `<div class="p">${inner}</div>`}<div class="c"></div></body></html>`, {
  name: 'P', viewport: {min: 400, max: 600, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}],
  css: `body{margin:0}.p{display:block;padding:10px 0;border:1px solid #000}.a,.b,.c{display:block;height:20px}${css}`});
const top = (r, box) => { const s = r.sizes.find(s => s.box === box && s.rect); return s && Number(String(s.rect.blockStart.constant).split('/').reduce((a, b) => a / b)); };
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message);
const three = '<div class="a"></div><div class="e"></div><div class="b"></div>';

test('between two boxes, the largest of all four margins separates them', () => {
  const r = run('.a{margin-bottom:10px}.e{display:block;margin:30px 0 15px}.b{margin-top:5px}', three);
  assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
  // .a at 11 (border 1 + padding 10), ends at 31; the empty box sits 30 below (its top margin with .a's), .b 30 below.
  assert.equal(top(r, '.a'), 11);
  assert.equal(top(r, '.e'), 61);
  assert.equal(top(r, '.b'), 61);
});

test('empty boxes at a container edge with no padding or border there collapse through it: Unknown', () => {
  const bare = '.p{padding:0;border:0}';
  for (const [css, inner] of [
    [`${bare}.e{display:block;margin-bottom:12px}`, '<div class="e"></div><div class="b"></div>'],
    // Zero margins on the empty box: the next box's top margin still reaches the container's top through it.
    [`${bare}.e{display:block}.b{margin-top:12px}`, '<div class="e"></div><div class="b"></div>'],
    [`${bare}.a{margin-bottom:0}.e{display:block;margin-top:9px}`, '<div class="a"></div><div class="e"></div>'],
  ]) assert.equal(run(css, inner).status, 'unknown', `${css} ${inner}`);
});

test('a plain block whose first child is empty does not let margins out through it', () => {
  // .q has no padding: the empty .e and .b's top margin collapse through .q and .p's padding stops them.
  const r = run('.q{display:block}.e{display:block;margin-bottom:14px}.b{margin-top:5px}', '', '<div class="p"><div class="q"><div class="e"></div><div class="b"></div></div></div>');
  assert.equal(r.status, 'unknown', JSON.stringify(unknowns(r)));
});

test('what is not an empty block stays Unknown where its margins would matter', () => {
  // A box with a min-height is not empty (its margins do not collapse together); its height is 10px.
  const min = run('.e{display:block;min-height:10px;margin:30px 0 15px}', three);
  assert.equal(min.status, 'unknown');
  assert.ok(unknowns(min).some(m => /may be empty/.test(m)), JSON.stringify(unknowns(min)));
});

// Found in review (#151): boxes with nothing in them whose margins do not collapse together in the browsers. A list
// item's outside marker makes a line box; a box that establishes a formatting context (container-type, align-content,
// content-visibility, contain, multicol) keeps its margins apart; an aspect-ratio gives it a height. None is laid out as
// an empty block: Unknown where its margins would matter.
test('an empty-looking box that does not collapse through stays Unknown', () => {
  const base = '.a{margin-bottom:5px}.e{display:block;margin:20px 0 13px}.b{margin-top:5px}';
  for (const extra of ['.e{display:list-item}', '.e{container-type:inline-size}', '.e{align-content:center}', '.e{aspect-ratio:1/1;width:20px}',
    '.e{content-visibility:auto}', '.e{contain:layout}', '.e{column-count:2}']) {
    const r = run(base + extra, three);
    assert.equal(r.status, 'unknown', `${extra}: ${JSON.stringify(unknowns(r))}`);
  }
  const list = analyzeHTML('<html lang="en"><body><ul class="p"><li class="a"></li><li class="e"></li><li class="b"></li></ul><div class="c"></div></body></html>', {
    name: 'P', viewport: {min: 400, max: 600, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}],
    css: 'body{margin:0}.p{display:block;padding:10px 0;border:1px solid #000;margin:0}.a,.b,.c{display:block;height:20px}' + base.replace('.e{display:block;', '.e{')});
  assert.equal(list.status, 'unknown', JSON.stringify(unknowns(list)));
  // With no marker, an empty list item is an empty block.
  assert.equal(run(base + '.e{display:list-item;list-style-type:none}', three).status, 'verified');
});
