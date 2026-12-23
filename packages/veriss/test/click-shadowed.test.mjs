// click-shadowed (#47): a control the user sees through a see-through layer of its own widget that takes the pointer
// (a video ad's × under its click-to-play overlay, rgba(0,0,0,.8)). It looks clickable and is not: the tap lands on the
// layer. E_A11Y_CLICK_SHADOWED takes the place of E_A11Y_OCCLUDED for that pair, as E_A11Y_INVISIBLE_BLOCKER does for a
// layer that paints nothing. A layer that hides the control (opaque), covers only part of it, or is a page scrim from
// another widget stays E_A11Y_OCCLUDED. Measured with elementFromPoint in Chromium, Firefox and WebKit
// (e2e/layout-accessibility.spec.mjs).
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const viewport = {min: 400, max: 400, height: {min: 300, max: 300}};
// A 300x200 ad with a 24px × in its top-right corner (z-index 1) and an overlay over the ad (z-index 2).
const ad = ({x = 'cursor:pointer', overlay = 'background:rgba(0,0,0,.8)', inner = '', xTag = 'div', page = ''} = {}) => {
  const close = xTag === 'button' ? '<button class="x" aria-label="Close"></button>' : '<div class="x"></div>';
  return analyzeHTML(`<html lang="en"><body><main><div class="ad">${close}<div class="ov">${inner}</div></div>${page}</main></body></html>`, {name: 'ad', viewport, accessibility: true,
    css: 'html{color:#000;background:#fff}body{margin:0}main{display:block}.ad{display:block;position:relative;width:300px;height:200px;background:#ccc}'
      + `.x{position:absolute;top:0;right:0;width:24px;height:24px;background:#fff;z-index:1;appearance:none;border:0;padding:0;${x}}`
      + `.ov{position:absolute;inset:0;z-index:2;${overlay}}.i{position:absolute;top:0;right:0;width:30px;height:30px;background:#000}.scrim{position:fixed;inset:0;z-index:5;background:rgba(0,0,0,.5)}`});
};
const codes = r => [...new Set(r.diagnostics.filter(d => d.box === '.x' && /^E_A11Y_(?:OCCLUDED|CLICK_SHADOWED|INVISIBLE_BLOCKER)$/.test(d.code)).map(d => d.code))];

test('a see-through overlay of the same widget over its × is E_A11Y_CLICK_SHADOWED, not E_A11Y_OCCLUDED', () => {
  assert.deepEqual(codes(ad()), ['E_A11Y_CLICK_SHADOWED']);
  assert.deepEqual(codes(ad({xTag: 'button', x: ''})), ['E_A11Y_CLICK_SHADOWED']);
  assert.deepEqual(codes(ad({overlay: 'background:#000;opacity:.5'})), ['E_A11Y_CLICK_SHADOWED']);
  const f = ad().diagnostics.find(d => d.code === 'E_A11Y_CLICK_SHADOWED');
  assert.equal(f.rule, 'click-shadowed');
  assert.match(f.message, /\.ov/);
});

test('an overlay that hides the ×, covers only part of it or belongs to another widget stays E_A11Y_OCCLUDED', () => {
  // Opaque: the × is not seen.
  assert.deepEqual(codes(ad({overlay: 'background:#000'})), ['E_A11Y_OCCLUDED']);
  // Nearly opaque.
  assert.deepEqual(codes(ad({overlay: 'background:rgba(0,0,0,.95)'})), ['E_A11Y_OCCLUDED']);
  // A background image may be opaque over it.
  assert.deepEqual(codes(ad({overlay: 'background:rgba(0,0,0,.5) url(play.png)'})), ['E_A11Y_OCCLUDED']);
  // Something opaque of the overlay's own over the ×.
  assert.deepEqual(codes(ad({inner: '<div class="i"></div>'})), ['E_A11Y_OCCLUDED']);
  // Only part of the ×: the rest still takes the tap.
  assert.deepEqual(codes(ad({overlay: 'background:rgba(0,0,0,.8);inset:12px 0 0 0'})), ['E_A11Y_OCCLUDED']);
  // A page scrim over the whole page is not the ad's: the ad's controls are behind a modal's backdrop.
  assert.deepEqual(codes(ad({overlay: 'display:none', page: '<div class="scrim"></div>'})), ['E_A11Y_OCCLUDED']);
});

test('an overlay that lets the pointer through is no finding', () => {
  assert.deepEqual(codes(ad({overlay: 'background:rgba(0,0,0,.8);pointer-events:none'})), []);
});
