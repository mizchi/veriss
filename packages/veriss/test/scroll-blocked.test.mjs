// scroll-blocked (#51, the CSS form): a swipe that starts on a box whose touch-action leaves out vertical panning (none,
// pan-x, pinch-zoom) does not scroll the page. A box that spans the viewport's width leaves no room beside it to swipe;
// at half the viewport's height or more it takes most swipes. Measured in Chromium with touch scroll gestures
// (e2e/layout-accessibility.spec.mjs).
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// A touch device: overlay scrollbars take no room.
const options = {accessibility: true, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}], viewport: {min: 400, max: 400, height: {min: 600, max: 600}}};
const base = 'html{color:#000;background:#fff}body{margin:0}main{display:block}';
const run = (box, {page = 'height:3000px'} = {}) => analyzeHTML('<html lang="en"><body><main><div class="b"></div><div class="f"></div></main></body></html>',
  {name: 'scroll', css: `${base}.f{display:block;${page}}.b{display:block;${box}}`, ...options});
const blocked = r => r.accessibility.warnings.filter(d => d.code === 'W_A11Y_SCROLL_BLOCKED');

test('a full-width box with touch-action none, pan-x or pinch-zoom over half the viewport blocks scrolling', () => {
  for (const action of ['none', 'pan-x', 'pinch-zoom', 'pan-x pinch-zoom', 'pan-left']) {
    const found = blocked(run(`height:400px;touch-action:${action}`));
    assert.equal(found.length, 1, action);
    assert.match(found[0].message, /touch-action/);
    assert.equal(found[0].rule, 'scroll-blocked');
  }
});

test('vertical panning left in, or a box that is not hit, does not block', () => {
  for (const action of ['auto', 'manipulation', 'pan-y', 'pan-down', 'pan-up pinch-zoom', 'pan-x pan-y'])
    assert.deepEqual(blocked(run(`height:400px;touch-action:${action}`)), [], action);
  assert.deepEqual(blocked(run('height:400px;touch-action:none;pointer-events:none')), []);
  assert.deepEqual(blocked(run('height:400px;touch-action:none;visibility:hidden')), []);
});

test('room to swipe beside or below it, or a page that does not scroll, does not block', () => {
  // Narrower than the viewport: a swipe beside it scrolls.
  assert.deepEqual(blocked(run('width:200px;height:400px;touch-action:none')), []);
  // Under half the viewport's height.
  assert.deepEqual(blocked(run('height:200px;touch-action:none')), []);
  // The page fits the viewport: there is nothing to scroll.
  assert.deepEqual(blocked(run('height:400px;touch-action:none', {page: 'height:100px'})), []);
});

test('only the outermost box that blocks is reported', () => {
  const r = analyzeHTML('<html lang="en"><body><main><div class="b"><div class="c"></div></div><div class="f"></div></main></body></html>', {name: 'nested',
    css: `${base}.f{display:block;height:3000px}.b{display:block;height:400px;touch-action:none}.c{display:block;height:400px;touch-action:none}`, ...options});
  assert.equal(blocked(r).length, 1);
  assert.match(blocked(r)[0].message, /^\.b has/);
});

test('a fixed layer over the whole viewport blocks; a box inside one that clips is left out', () => {
  assert.equal(blocked(run('position:fixed;inset:0;touch-action:none')).length, 1);
  const r = analyzeHTML('<html lang="en"><body><main><div class="p"><div class="b"></div></div><div class="f"></div></main></body></html>', {name: 'clipped',
    css: `${base}.f{display:block;height:3000px}.p{display:block;height:100px;overflow:hidden}.b{display:block;height:400px;touch-action:none}`, ...options});
  assert.deepEqual(blocked(r), []);
});
