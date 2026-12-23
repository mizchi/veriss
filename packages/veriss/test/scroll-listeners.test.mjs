// scroll-blocked from listeners (#51): a non-passive touchstart, touchmove or wheel listener on a document root (window,
// document, html, body) may cancel every swipe or wheel turn that starts in that document, and nothing in the DOM or CSS
// shows it. A capture step passes them as the listeners option (CDP DOMDebugger.getEventListeners): on the page itself,
// the whole page; in a frame (frame: a selector of the iframe), the frame's box. A warning, as the input cannot say
// whether the handler calls preventDefault(); prevents: true (the capture step saw defaultPrevented) makes it an error.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const options = {accessibility: true, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}], viewport: {min: 400, max: 400, height: {min: 600, max: 600}}};
const page = (listeners, {tall = true, frame = ''} = {}) => analyzeHTML(`<html lang="en"><body><main>${frame}<div class="f"></div></main></body></html>`, {name: 'L', ...options, listeners,
  css: `html{color:#000;background:#fff}body{margin:0}main{display:block}.f{display:block;height:${tall ? 3000 : 100}px}.ad{display:block;width:300px;height:250px;border:0}`});
const found = r => [...r.accessibility.warnings, ...r.diagnostics].filter(d => /_A11Y_SCROLL_BLOCKED$/.test(d.code)).map(d => [d.code, d.box]);
const ad = '<iframe class="ad" title="Ad" src="https://ads.example/x"></iframe>';

test('a non-passive listener on the page root blocks scrolling of the whole page', () => {
  for (const target of ['window', 'document', 'html', 'body']) for (const type of ['touchmove', 'touchstart', 'wheel']) {
    const r = page([{target, type, passive: false}]);
    assert.deepEqual([...new Set(found(r).map(([code]) => code))], ['W_A11Y_SCROLL_BLOCKED'], `${target} ${type}`);
  }
  const r = page([{target: 'document', type: 'touchmove', passive: false}]);
  const w = r.accessibility.warnings.find(d => d.code === 'W_A11Y_SCROLL_BLOCKED');
  assert.equal(w.rule, 'scroll-blocked');
  assert.match(w.message, /touchmove/);
});

test('prevents: true makes it an error', () => {
  const r = page([{target: 'document', type: 'touchmove', passive: false, prevents: true}]);
  assert.deepEqual([...new Set(found(r).map(([code]) => code))], ['E_A11Y_SCROLL_BLOCKED']);
  assert.equal(r.status, 'violated');
});

test('a listener in a frame blocks scrolling where the frame is', () => {
  const r = page([{frame: 'iframe.ad', target: 'document', type: 'touchmove', passive: false}], {frame: ad});
  assert.deepEqual(found(r), [['W_A11Y_SCROLL_BLOCKED', '.ad']]);
  // A frame selector that matches nothing reports nothing (and says so in a note).
  const none = page([{frame: '#gone', target: 'document', type: 'touchmove', passive: false}], {frame: ad});
  assert.deepEqual(found(none), []);
  assert.ok(none.accessibility.notes.some(n => /#gone/.test(n)));
});

test('passive listeners and a page that does not scroll are no finding', () => {
  assert.deepEqual(found(page([{target: 'document', type: 'touchmove', passive: true}])), []);
  assert.deepEqual(found(page([{target: 'document', type: 'touchmove', passive: false}], {tall: false})), []);
});

test('a malformed listeners option is rejected', () => {
  for (const bad of [{}, [{target: 'canvas', type: 'touchmove', passive: false}], [{target: 'document', type: 'click', passive: false}], [{target: 'document', type: 'wheel'}], [{target: 'document', type: 'wheel', passive: false, frame: 'div > iframe'}]])
    assert.throws(() => page(bad), /listeners/i, JSON.stringify(bad));
});
