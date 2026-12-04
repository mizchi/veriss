// clip-path: inset() on a box that covers others (#49, first step): the box paints and takes the pointer only inside the
// inset rectangle, which is what it covers in occluded-target, invisible-blocker and focus-obscured. Lengths in px or %
// (of the border box), not negative, without round; other shapes, its descendants and the click trap stay Unknown
// (U_A11Y_CLIPPED). Measured with elementFromPoint in Chromium, Firefox and WebKit (e2e/layout-clip-path-inset.spec.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const g = 'display:grid;grid-template-columns:minmax(0,1fr)';
const viewport = {min: 320, max: 800, height: {min: 480, max: 900}};
const codes = (r, code) => r.diagnostics.filter(d => d.code === code);
// A card of two 40px rows: a button in the first, nothing in the second; an absolute layer over the whole card.
const card = (layerCSS, layerInner = '') => analyzeHTML(`<html lang="en"><body><main class="page"><div class="card"><button class="b" aria-label="Save"></button><div class="gap"></div><div class="layer">${layerInner}</div></div></main></body></html>`, {
  name: 'P', viewport, accessibility: true,
  css: `*{box-sizing:border-box;margin:0}html,body,.page{${g}}.page{background:#fff;color:#000}.card{${g};position:relative;grid-auto-rows:40px}`
    + '.b{appearance:none;display:block;padding:0;border:0;min-width:0;min-height:0;height:40px;background:#246}.gap{display:block}'
    + `.layer{position:absolute;inset:0;background:#fff}.t{display:block;height:10px}${layerCSS}`,
});

test('a cover clipped off the target by inset() does not cover it, and the page is decided', () => {
  for (const clip of ['inset(40px 0 0 0)', 'inset(50% 0 0 0)', 'inset(40px 0px 0px)', 'inset(41px 10% 0 5px) border-box', 'border-box inset(40px 0 0 0)']) {
    const r = card(`.layer{clip-path:${clip}}`);
    assert.equal(r.status, 'verified', `${clip}: ${r.diagnostics.map(d => d.code + ' ' + d.message).join(' | ')}`);
  }
});

test('a cover whose inset() still reaches the target covers it there', () => {
  for (const clip of ['inset(0 0 40px 0)', 'inset(0 0 0 60%)', 'inset(10px 30px)', 'inset(39px 0 0 0)']) {
    const r = card(`.layer{clip-path:${clip}}`);
    assert.deepEqual(codes(r, 'E_A11Y_OCCLUDED').map(d => d.box), ['.b'], clip);
    assert.deepEqual(codes(r, 'U_A11Y_CLIPPED').filter(d => d.was === 'E_A11Y_OCCLUDED'), [], clip);
  }
  // Clipped to nothing on one axis: nothing painted, nothing covered.
  assert.equal(card('.layer{clip-path:inset(0 50% 0 50%)}').status, 'verified');
});

test('what the inset does not model stays Unknown', () => {
  for (const clip of ['inset(0 0 0 60% round 4px)', 'inset(-10px 0 0 0)', 'inset(0 0 0 60%) content-box', 'polygon(0 0, 100% 0, 100% 50%, 0 50%)']) {
    const r = card(`.layer{clip-path:${clip}}`);
    assert.deepEqual(codes(r, 'E_A11Y_OCCLUDED'), [], clip);
    assert.ok(codes(r, 'U_A11Y_CLIPPED').length > 0, clip);
  }
  // A transformed cover: the inset is in its own coordinates.
  assert.ok(codes(card('.layer{clip-path:inset(0 0 0 60%);transform:scale(0.5)}'), 'U_A11Y_CLIPPED').length > 0);
  // Its descendants are clipped too, which is not modeled: a child over the button stays Unknown.
  const child = card('.layer{background:none;clip-path:inset(40px 0 0 0)}.t{background:#fff}', '<div class="t"></div>');
  assert.deepEqual(codes(child, 'E_A11Y_OCCLUDED'), []);
  assert.ok(codes(child, 'U_A11Y_CLIPPED').length > 0);
});
