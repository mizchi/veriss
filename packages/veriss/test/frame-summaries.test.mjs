// Frame summaries (#50): the caller analyses a frame's document on its own and states what it holds (frames option).
// A click trap behind a frame is then decided (E_A11Y_CLICK_TRAP or no finding, not U_), and a frame whose content does
// not paint over host controls is E_A11Y_DEAD_FRAME.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const viewport = {min: 320, max: 800, height: {min: 600, max: 900}};
const line = {minInlineSize: 40, maxInlineSize: 40, intrinsicBlockSize: 20};
const base = '*{box-sizing:border-box;margin:0}body{display:block;background:#fff;color:#000}main{display:block}'
  + '.l,.m{display:block;width:100px;height:40px;color:#000;font-size:16px;line-height:20px}';
const host = '<main><a class="l" href="/a">First</a><a class="m" href="/b">Second</a></main>';
const page = (layer, css, frames) =>
  analyzeHTML(`<html lang="en"><body>${host}${layer}</body></html>`, {name: 'P', viewport, accessibility: true,
    boxes: {'.l': line, '.m': line}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}], css: base + css, ...(frames ? {frames} : {})});
const find = (report, code) => report.diagnostics.filter(d => d.code === code);
const codes = report => JSON.stringify(report.diagnostics.map(d => d.code));

// A sticky ad: a full-viewport overlay showing only an ad frame (its close button is inside the frame, or not).
const overlay = '.ov{position:fixed;top:0;left:0;right:0;bottom:0;z-index:2147483647;background:#000}.f{display:block;position:absolute;top:100px;left:10px;width:300px;height:250px;border:0}';
const ad = '<div class="ov"><iframe class="f" title="Advertisement" src="https://example.com/ad"></iframe></div>';

test('without a summary the trap behind a frame stays Unknown', () => {
  const r = page(ad, overlay);
  assert.equal(find(r, 'E_A11Y_CLICK_TRAP').length, 0);
  assert.ok(find(r, 'U_A11Y_CLICK_TRAP').length > 0, codes(r));
});

test('a frame whose summary has no dismiss control is no way out: the trap is an error', () => {
  const r = page(ad, overlay, [{selector: '.f', paintsContent: true, contentBlockSize: 250, controls: 1, dismiss: false}]);
  assert.equal(find(r, 'U_A11Y_CLICK_TRAP').length, 0, codes(r));
  const [trap] = find(r, 'E_A11Y_CLICK_TRAP');
  assert.ok(trap, codes(r));
  assert.equal(trap.box, '.ov');
  assert.match(trap.message, /\.f is a frame whose content has no dismiss control \(frames summary\)/);
  assert.ok(trap.exits.some(e => e.box === '.f'));
});

test('a frame whose summary has a dismiss control is the way out: no trap', () => {
  const r = page(ad, overlay, [{selector: '.f', paintsContent: true, contentBlockSize: 250, controls: 2, dismiss: true}]);
  assert.equal(find(r, 'U_A11Y_CLICK_TRAP').length, 0, codes(r));
  assert.equal(find(r, 'E_A11Y_CLICK_TRAP').length, 0, codes(r));
});

test('a dismiss control in a frame that paints nothing is no way out', () => {
  const r = page(ad, overlay, [{selector: '.f', paintsContent: false, contentBlockSize: 0, controls: 0, dismiss: true}]);
  assert.equal(find(r, 'U_A11Y_CLICK_TRAP').length, 0, codes(r));
  const [trap] = find(r, 'E_A11Y_CLICK_TRAP');
  assert.ok(trap, codes(r));
  assert.match(trap.message, /\.f is a frame whose content paints nothing/);
});

// A video ad's close() collapsed its content to height 0, but the host's fixed iframe stays over the links.
const left = '.f{position:fixed;top:0;left:0;width:375px;height:211px;border:0;z-index:100;display:block}';
const slot = '<iframe class="f" title="Advertisement" src="https://example.com/ad"></iframe>';

test('a frame left behind (content collapsed) over host links is E_A11Y_DEAD_FRAME on the frame', () => {
  const r = page(slot, left, [{selector: '.f', paintsContent: false, contentBlockSize: 0, controls: 0, dismiss: false}]);
  const dead = find(r, 'E_A11Y_DEAD_FRAME');
  assert.ok(dead.length > 0, codes(r));
  assert.ok(dead.every(d => d.box === '.f' && d.severity === 'error' && d.rule === 'dead-frame'));
  assert.deepEqual(dead[0].covered, ['.l', '.m']);
  assert.match(dead[0].message, /\.f covers 2 controls of the page \(\.l, \.m\), but its content paints nothing/);
});

test('content far below the frame height leaves the frame dead where it covers controls', () => {
  const r = page(slot, left, [{selector: '.f', paintsContent: true, contentBlockSize: 4, controls: 0, dismiss: false}]);
  const [dead] = find(r, 'E_A11Y_DEAD_FRAME');
  assert.ok(dead, codes(r));
  assert.match(dead.message, /its content is 4px tall, less than half the frame's height/);
});

test('a frame whose content fills it is not dead, and one that covers no control is not reported', () => {
  const live = page(slot, left, [{selector: '.f', paintsContent: true, contentBlockSize: 211, controls: 1, dismiss: true}]);
  assert.equal(find(live, 'E_A11Y_DEAD_FRAME').length, 0, codes(live));
  const aside = page(slot, left.replace('top:0', 'top:400px'), [{selector: '.f', paintsContent: false, contentBlockSize: 0, controls: 0, dismiss: false}]);
  assert.equal(find(aside, 'E_A11Y_DEAD_FRAME').length, 0, codes(aside));
});

test('a summary whose selector matches no frame is a note', () => {
  const r = page(slot, left, [{selector: '.nope', paintsContent: false, controls: 0, dismiss: false}]);
  assert.equal(find(r, 'E_A11Y_DEAD_FRAME').length, 0);
  assert.ok(r.accessibility.notes.some(n => /frames: no placed iframe matches \.nope/.test(n)), JSON.stringify(r.accessibility.notes));
});

test('the frames option is validated', () => {
  const bad = frames => assert.throws(() => page(slot, left, frames), /Invalid frames option/);
  bad({});
  bad([{selector: '.f'}]);
  bad([{selector: '.f', paintsContent: 'no', controls: 0, dismiss: false}]);
  bad([{selector: '.f', paintsContent: true, controls: -1, dismiss: false}]);
  bad([{selector: '.f', paintsContent: true, controls: 0, dismiss: false, extra: 1}]);
  bad([{selector: '.f', paintsContent: true, contentBlockSize: -1, controls: 0, dismiss: false}]);
});

test('an unplaced frame candidate: its position and content are unknown, and the reason is the actual one', () => {
  const css = overlay.replace('.f{display:block;position:absolute;top:100px;left:10px;', '.w{position:absolute;top:0;left:0;width:300px;height:250px;overflow:auto}.f{display:block;');
  const r = page('<div class="ov"><div class="w"><iframe class="f" title="Advertisement"></iframe></div></div>', css);
  const [unknown] = find(r, 'U_A11Y_CLICK_TRAP');
  assert.ok(unknown, codes(r));
  assert.match(unknown.message, /the position and content of \.f are not known \(it is inside a box that scrolls\)/);
  // With a summary that has a dismiss control, only its position is unknown.
  const told = page('<div class="ov"><div class="w"><iframe class="f" title="Advertisement"></iframe></div></div>', css, [{selector: '.f', paintsContent: true, contentBlockSize: 250, controls: 1, dismiss: true}]);
  const [still] = find(told, 'U_A11Y_CLICK_TRAP');
  assert.ok(still, codes(told));
  assert.match(still.message, /the position of \.f is not known/);
  // With one that has none, the frame is no way out wherever it sits: an error.
  const none = page('<div class="ov"><div class="w"><iframe class="f" title="Advertisement"></iframe></div></div>', css, [{selector: '.f', paintsContent: true, contentBlockSize: 250, controls: 0, dismiss: false}]);
  assert.equal(find(none, 'U_A11Y_CLICK_TRAP').length, 0, codes(none));
  assert.ok(find(none, 'E_A11Y_CLICK_TRAP').length > 0, codes(none));
});
