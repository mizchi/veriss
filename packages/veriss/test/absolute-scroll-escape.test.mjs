import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// W_LAYOUT_ABSOLUTE_SCROLL_ESCAPE: a position: absolute box whose containing block is outside a scroll container that
// holds it in the DOM is placed against that outer box, so it does not move when the scroll container scrolls (a file
// tree's [+] buttons stay put while the rows scroll under them). Structural: insets and sizes do not matter.
const tree = (css, {rows = 12, html = ''} = {}) => analyzeHTML(`<html lang="en"${html}><body><main><div class="panel"><h3>Assets</h3><div class="list"><div class="items">${
  Array.from({length: rows}, (_, i) => `<div class="row"><span class="toggle">+</span><span class="caption">dir${i}</span></div>`).join('')}</div></div></div></main></body></html>`, {
  name: 'T', viewport: {min: 320, max: 800, height: {min: 480, max: 900}},
  css: `*{box-sizing:border-box;margin:0}.panel{position:relative;width:300px;height:400px}h3{height:40px}.list{overflow-y:auto;height:300px}.row{display:flex;height:35px;padding:0 20px}.toggle{position:absolute;left:8px;width:8px;height:20px}.caption{width:100px;height:20px}${css}`,
});
const escapes = report => (report.layoutWarnings ?? []).filter(w => w.code === 'W_LAYOUT_ABSOLUTE_SCROLL_ESCAPE');

test('an absolute button placed against a box outside the list that scrolls is a warning', () => {
  const report = tree('', {rows: 2});
  const found = escapes(report);
  assert.deepEqual(found.map(w => [w.box, w.scroller, w.containingBlock]), [['.toggle', '.list', '.panel'], ['.toggle', '.list', '.panel']]);
  assert.match(found[0].message, /does not scroll with/);
  assert.match(found[0].message, /position: relative/);
  // The layout stays Unknown (the scroll offset moves the rows, not the box).
  assert.equal(report.status, 'unknown');
});

test('no warning once the row is the containing block', () => {
  assert.deepEqual(escapes(tree('.row{position:relative}', {rows: 2})), []);
  // A transform makes the row the containing block too.
  assert.deepEqual(escapes(tree('.row{transform:translateX(0)}', {rows: 2})), []);
});

test('no warning without a scroll container between the box and its containing block', () => {
  assert.deepEqual(escapes(tree('.list{overflow-y:visible;height:auto}', {rows: 2})), []);
  // The scroll container is the containing block: the box scrolls with the content.
  assert.deepEqual(escapes(tree('.list{position:relative}', {rows: 2})), []);
  // overflow: hidden is not scrolled by the user (only by script): not reported. (overflow-y: hidden alone is not it:
  // overflow-x visible then computes to auto, a horizontal scroll container.)
  assert.deepEqual(escapes(tree('.list{overflow:hidden}', {rows: 2})), []);
  // overflow on html is the page's scroll, which moves the initial containing block too.
  assert.deepEqual(escapes(tree('.panel{position:static}.list{overflow-y:visible;height:auto}html{overflow-y:auto}', {rows: 2})), []);
});

test('the initial containing block outside a scroll container is a warning too', () => {
  const found = escapes(tree('.panel{position:static}', {rows: 1}));
  assert.deepEqual(found.map(w => [w.box, w.scroller, w.containingBlock]), [['.toggle', '.list', 'the page']]);
});
