// clip-path: polygon() on a cover (#49): a rectilinear polygon (every edge horizontal or vertical) whose coordinates are
// lengths, percentages or calc() of the two is a union of rectangles, so a cover clipped by it covers only those. The
// order of its coordinates may depend on the viewport ((100% - 200px) / 2 against 100px): the viewport range is split
// where it changes. A polygon with a slanted edge stays Unknown (U_A11Y_CLIPPED).
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const line = {minInlineSize: 40, maxInlineSize: 40, intrinsicBlockSize: 20};
const viewport = {min: 320, max: 800, height: {min: 600, max: 900}};
// .l at the left edge, .m centred (100px wide), both at y 100..140; a fixed overlay over the whole viewport.
const run = clip => analyzeHTML('<html lang="en"><body><main><a class="l" href="/a">Left</a><a class="m" href="/b">Mid</a></main><div class="ov"></div></body></html>', {name: 'P', viewport, accessibility: true,
  boxes: {'.l': line, '.m': line}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}],
  css: `*{box-sizing:border-box;margin:0}body{display:block;background:#fff;color:#000}main{display:block;padding-top:100px}.l,.m{display:block;width:100px;height:40px;color:#000;font-size:16px;line-height:20px}.m{margin-left:auto;margin-right:auto}.ov{position:fixed;top:0;left:0;right:0;bottom:0;z-index:10;background:rgba(0,0,0,.5);clip-path:${clip}}`});
const on = (r, code, box) => r.diagnostics.filter(d => d.code === code && d.box === box && (d.rule === 'occluded-target' || d.was === 'E_A11Y_OCCLUDED' || code === 'E_A11Y_OCCLUDED'));
const codes = r => JSON.stringify(r.diagnostics.filter(d => ['.l', '.m'].includes(d.box)).map(d => `${d.code} ${d.box}`));

// A "donut": the whole viewport but a 200px column in the middle (two strips joined along the top edge).
const L = 'calc((100% - 200px) / 2)', R = 'calc((100% + 200px) / 2)';
const donut = `polygon(0 0, 0 100%, ${L} 100%, ${L} 0, ${R} 0, ${R} 100%, 100% 100%, 100% 0)`;

test('a donut overlay covers the link under its strip, not the one in its hole', () => {
  const r = run(donut);
  assert.ok(on(r, 'E_A11Y_OCCLUDED', '.l').length > 0, codes(r));
  assert.equal(on(r, 'U_A11Y_CLIPPED', '.l').length, 0, codes(r));
  assert.equal(on(r, 'E_A11Y_OCCLUDED', '.m').length, 0, codes(r));
  assert.equal(on(r, 'U_A11Y_CLIPPED', '.m').length, 0, codes(r));
});

test('where the strip is narrower than the link, it covers part of it (the viewport range splits at 400px)', () => {
  const r = run(donut);
  // The strip is (vw - 200) / 2 wide: under 100px (the link's width) below 400px, so .l is covered over its whole
  // width only from 400px; it is covered at every width, in part below 400.
  const ranges = on(r, 'E_A11Y_OCCLUDED', '.l').map(d => [d.range.min, d.range.max]);
  assert.ok(ranges.some(([min]) => min === 320), JSON.stringify(ranges));
  assert.ok(ranges.some(([, max]) => max === 800), JSON.stringify(ranges));
});

test('a narrower hole covers the middle link too; evenodd and nonzero agree on a simple polygon', () => {
  const narrow = run(donut.replaceAll('200px', '40px'));
  assert.ok(on(narrow, 'E_A11Y_OCCLUDED', '.m').length > 0, codes(narrow));
  const evenodd = run(donut.replace('polygon(', 'polygon(evenodd, '));
  assert.ok(on(evenodd, 'E_A11Y_OCCLUDED', '.l').length > 0, codes(evenodd));
  assert.equal(on(evenodd, 'E_A11Y_OCCLUDED', '.m').length, 0, codes(evenodd));
});

test('a polygon that leaves the links alone covers nothing; a slanted edge stays Unknown', () => {
  const bottom = run('polygon(0 300px, 100% 300px, 100% 100%, 0 100%)');
  assert.equal(on(bottom, 'E_A11Y_OCCLUDED', '.l').length + on(bottom, 'U_A11Y_CLIPPED', '.l').length, 0, codes(bottom));
  const slanted = run('polygon(0 0, 100% 0, 0 100%)');
  // (its Unknowns for the occluded target and the fixed box that hides it are one finding)
  assert.ok(slanted.diagnostics.some(d => d.code === 'U_A11Y_CLIPPED' && d.box === '.l'), codes(slanted));
  assert.equal(on(slanted, 'E_A11Y_OCCLUDED', '.l').length, 0, codes(slanted));
});
