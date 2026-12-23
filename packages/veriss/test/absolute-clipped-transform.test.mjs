// An absolute box with a transform, in a containing block that clips (overflow: hidden): the clip cuts the painted box,
// which the transform moves and scales (CSS Overflow 3 §3, CSS Transforms 1 §6), not its layout box. Transforms are
// modeled when the accessibility or integrity checks run; without them a transform stays Unknown (U_LAYOUT_CSS).
// (A 400×200 box scaled to half from its top-left corner fits a 200×100 frame exactly; measured in Chromium, Firefox and
// WebKit: nothing of it is cut off.)
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const run = (inner, options = {accessibility: {}}) => analyzeHTML('<html lang="en"><body><div class="frame"><div class="inner"></div></div></body></html>', {
  name: 'P',
  css: `*{box-sizing:border-box;margin:0}.frame{position:relative;width:200px;height:100px;overflow:hidden}.inner{position:absolute;top:0;left:0;${inner}}`,
  viewport: {min: 400, max: 400, height: {min: 300, max: 300}},
  ...options,
});
// The axes cut off (a box past both ends of an axis is reported once per end).
const clipped = r => [...new Set(r.diagnostics.filter(d => d.code === 'E_LAYOUT_ABSOLUTE_CLIPPED').map(d => /on the (\w+) axis/.exec(d.message)?.[1] ?? d.message))].sort();

test('a box scaled down from its top-left corner to fit the clipping frame is not cut off', () => {
  assert.deepEqual(clipped(run('width:400px;height:200px;transform-origin:left top;transform:scale(0.5)')), []);
  assert.deepEqual(clipped(run('width:400px;height:200px;transform-origin:0 0;transform:scale(0.5, 0.5)')), []);
});

test('the same box scaled about its centre is painted past the frame on both axes', () => {
  // Painted at 100..300 × 50..150 in a 200×100 frame.
  assert.deepEqual(clipped(run('width:400px;height:200px;transform:scale(0.5)')), ['block', 'inline']);
});

test('a box that fits but is translated past the frame is cut off', () => {
  // Painted at 150..250 on the inline axis.
  assert.deepEqual(clipped(run('width:100px;height:50px;transform:translateX(150px)')), ['inline']);
});

test('a box scaled up past the frame is cut off', () => {
  assert.deepEqual(clipped(run('width:200px;height:100px;transform:scale(1.5)')), ['block', 'inline']);
});

test('without a transform the layout box is what is cut off, as before', () => {
  assert.deepEqual(clipped(run('width:400px;height:200px')), ['block', 'inline']);
  assert.deepEqual(clipped(run('width:200px;height:100px')), []);
});

test('without the accessibility or integrity checks a transform is still Unknown', () => {
  const r = run('width:400px;height:200px;transform-origin:left top;transform:scale(0.5)', {});
  assert.equal(r.status, 'unknown');
  assert.ok(r.diagnostics.some(d => d.code === 'U_LAYOUT_CSS' && /transform/.test(d.message)));
});

test('an arbitrary rotation leaves no axis-aligned painted box to judge: Unknown, not a verdict', () => {
  const r = run('width:400px;height:200px;transform:rotate(30deg)');
  assert.deepEqual(clipped(r), []);
  assert.ok(r.diagnostics.some(d => d.code === 'U_LAYOUT_CSS' && /no axis-aligned painted box/.test(d.message)), JSON.stringify(r.diagnostics.map(d => d.message)));
});

test('a panel moved past the viewport start edge is reported when visible', () => {
  const runPanel = visibility => analyzeHTML('<html lang="en"><body><nav class="panel" aria-label="Main"></nav></body></html>', {
    name: 'P',
    css: `*{box-sizing:border-box;margin:0}.panel{position:fixed;left:0;top:0;width:100px;height:50px;transform:translateX(-100%);visibility:${visibility}}`,
    viewport: {min: 400, max: 400, height: {min: 300, max: 300}},
    accessibility: {},
  });
  const atStart = report => report.diagnostics.some(d => d.code === 'E_LAYOUT_ABSOLUTE_START');
  assert.equal(atStart(runPanel('hidden')), false);
  assert.equal(atStart(runPanel('visible')), true);
});
