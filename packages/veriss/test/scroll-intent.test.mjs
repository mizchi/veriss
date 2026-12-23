// A scroll container (overflow auto or scroll on an axis) lets its content be scrolled to on that axis: content larger
// than a definite size is reachable, nothing is lost. By default the CSS overflow value states that intent (scrollIntent
// defaults to 'css'); an explicit contract on the box (overflow / overflowBlock: 'fit') still demands the content fit,
// and scrollIntent: 'contract' restores the old rule (only a contract waives the obligation). overflow hidden / clip cut
// the content off and stay errors. Browsers: e2e/layout-scroll-intent.spec.mjs scrolls each container to its end in
// Chromium, Firefox and WebKit.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const base = '*{margin:0;padding:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr)}.i{height:200px}';
const run = (css, body, options = {}) => analyzeHTML(`<html lang="en"><body>${body}</body></html>`, {name: 'P', css: base + css,
  viewport: {min: 320, max: 800, height: {min: 400, max: 800}}, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}], ...options});
const tracks = (r, axis) => r.diagnostics.filter(d => d.code === 'E_LAYOUT_TRACKS' && d.box === '.s' && (!axis || d.axis === axis));
const column = '<div class="s"><div class="i"></div><div class="i"></div><div class="i"></div></div>';
const row = '<div class="s"><div class="w"></div><div class="w"></div></div>';
const wide = '.w{flex:0 0 200px;height:20px}';

test('a definite-height block scroll container taller content is scrolled to, not an error', () => {
  for (const overflow of ['overflow-y:auto', 'overflow-y:scroll', 'overflow:auto', 'overflow:scroll']) {
    const r = run(`.s{display:block;height:300px;${overflow}}`, column);
    assert.deepEqual(tracks(r), [], overflow);
  }
});

test('a definite-height grid / flex column scroll container is scrolled to, not an error', () => {
  for (const display of ['display:grid;grid-template-columns:minmax(0,1fr)', 'display:flex;flex-direction:column']) {
    const r = run(`.s{${display};height:300px;overflow-y:auto}.i{flex-shrink:0}`, column);
    assert.deepEqual(tracks(r, 'block'), [], display);
  }
});

test('overflow hidden / clip still cut the content off: E_LAYOUT_TRACKS', () => {
  for (const overflow of ['overflow:hidden', 'overflow-y:clip', 'overflow:visible']) {
    const r = run(`.s{display:block;height:300px;${overflow}}`, column);
    assert.equal(tracks(r, 'block').length > 0, true, overflow);
  }
});

test('an explicit overflowBlock: fit contract still demands the content fit', () => {
  const r = run('.s{display:block;height:300px;overflow-y:auto}', column, {boxes: {'.s': {overflowBlock: 'fit'}}});
  assert.equal(tracks(r, 'block').length > 0, true);
  assert.equal(r.status, 'violated');
});

test("scrollIntent: 'contract' takes only a contract as the scroll intent (the old default)", () => {
  const css = '.s{display:block;height:300px;overflow-y:auto}';
  assert.equal(tracks(run(css, column, {scrollIntent: 'contract'}), 'block').length > 0, true);
  assert.deepEqual(tracks(run(css, column, {scrollIntent: 'contract', boxes: {'.s': {overflowBlock: 'scroll'}}}), 'block'), []);
  assert.deepEqual(tracks(run(css, column, {scrollIntent: 'css'}), 'block'), []);
  assert.throws(() => run(css, column, {scrollIntent: 'yes'}), /scrollIntent/);
});

test('overflow-y: auto makes overflow-x auto too: the inline axis also scrolls', () => {
  const flex = `.s{display:flex;width:300px;height:100px;overflow-y:auto}${wide}`;
  assert.deepEqual(tracks(run(flex, row), 'inline'), []);
  // overflow-x stated hidden beside it cuts the row off.
  assert.equal(tracks(run(flex.replace('overflow-y:auto', 'overflow-y:auto;overflow-x:hidden'), row), 'inline').length > 0, true);
  // and an explicit inline fit contract keeps the inline obligation.
  assert.equal(tracks(run(flex, row, {boxes: {'.s': {overflow: 'fit'}}}), 'inline').length > 0, true);
  // no overflow at all: the row overflows its box.
  assert.equal(tracks(run(flex.replace('overflow-y:auto', ''), row), 'inline').length > 0, true);
});

test('a scroll container that scrolls inside another still gets the nested-scroll warning (integrity)', () => {
  const css = '.o{display:block;height:300px;overflow-y:auto}.s{display:block;height:200px;overflow-y:auto}.i{height:300px}';
  const r = run(css, '<div class="o"><div class="s"><div class="i"></div></div><div class="i"></div></div>', {integrity: true});
  assert.deepEqual(r.diagnostics.filter(d => d.code === 'E_LAYOUT_TRACKS'), []);
  assert.ok((r.integrity?.warnings ?? []).some(w => w.code === 'W_LAYOUT_NESTED_SCROLL' && w.box === '.s'));
});
