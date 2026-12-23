// A box with its own cursor: pointer (W_A11Y_CLICK_LOOK: it looks clickable, so it most likely handles clicks) is a hit
// target for occluded-target and invisible-blocker, like a control: an ad's close "button" is a div with a click handler
// far more often than a <button>. From an ad's video UI, where the close div sat under the click-to-play overlay.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const viewport = {min: 320, max: 1280, height: {min: 600, max: 900}};
const run = (body, css) => analyzeHTML(`<html lang="en"><body><main>${body}</main></body></html>`, {
  name: 'P', viewport, accessibility: true, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}],
  css: '*{margin:0}button{border:0;padding:0}.box{position:relative;height:250px;background:#000}' + css,
});
const find = (report, code) => report.diagnostics.filter(d => d.code === code);
const close = '.close{position:absolute;top:5px;right:5px;width:30px;height:30px;z-index:1200;cursor:pointer;background:#fff}';

test('a cursor: pointer div under a later layer that takes the pointer is occluded (click-shadowed: it shows through)', () => {
  // The layer is see-through and of the same widget, so the close div is seen and still not clickable (#47).
  const r = run('<div class="box"><div class="overlay"></div><div class="close"></div></div>',
    '.overlay{position:absolute;inset:0;z-index:10000;background:rgba(0,0,0,.8);cursor:pointer}' + close);
  assert.deepEqual(find(r, 'E_A11Y_OCCLUDED').filter(d => d.box === '.close'), []);
  const hits = find(r, 'E_A11Y_CLICK_SHADOWED').filter(d => d.box === '.close');
  assert.ok(hits.length > 0, JSON.stringify(r.diagnostics.map(d => `${d.code}(${d.box})`)));
  assert.ok(hits.every(d => typeof d.cover === 'string'));
  assert.ok(hits.every(d => d.clickLook === true));
  assert.match(hits[0].message, /cursor: pointer/);
  assert.equal(r.status, 'violated');
});

test('the same div above the layer is not occluded, nor is the layer it sits on', () => {
  // The close div lies inside the pointer overlay: a control placed on a clickable surface is not a cover of it.
  const r = run('<div class="box"><div class="overlay"></div><div class="close"></div></div>',
    '.overlay{position:absolute;inset:0;z-index:1000;background:rgba(0,0,0,.8);cursor:pointer}' + close);
  assert.equal(find(r, 'E_A11Y_OCCLUDED').length, 0, JSON.stringify(find(r, 'E_A11Y_OCCLUDED')));
  // A button on a clickable card, likewise.
  const card = run('<div class="card"><button class="b" aria-label="Save"></button></div><div class="x"></div>',
    '.card{position:relative;height:100px;cursor:pointer;background:#eee}.b{position:absolute;top:10px;right:10px;width:30px;height:30px;background:#fff}.x{height:10px}');
  assert.equal(find(card, 'E_A11Y_OCCLUDED').length, 0, JSON.stringify(find(card, 'E_A11Y_OCCLUDED')));
});

test('a cover that reaches past the clickable box still occludes it where it covers it', () => {
  // A bar sliding over part of a pointer card: it is not inside the card.
  const r = run('<div class="card"></div><div class="bar"></div>',
    '.card{position:relative;height:100px;cursor:pointer;background:#eee}.bar{position:absolute;top:50px;left:0;right:0;height:100px;background:#333}');
  assert.ok(find(r, 'E_A11Y_OCCLUDED').some(d => d.box === '.card' && d.clickLook), JSON.stringify(r.diagnostics.map(d => `${d.code}(${d.box})`)));
});

test('a layer with pointer-events: none over it does not occlude it', () => {
  const r = run('<div class="box"><div class="overlay"></div><div class="close"></div></div>',
    '.overlay{position:absolute;inset:0;z-index:10000;background:rgba(0,0,0,.8);pointer-events:none}' + close);
  assert.equal(find(r, 'E_A11Y_OCCLUDED').filter(d => d.box === '.close').length, 0);
});

test('a layer that paints nothing over it is an invisible blocker', () => {
  const r = run('<div class="box"><div class="overlay"></div><div class="close"></div></div>',
    '.overlay{position:absolute;inset:0;z-index:10000}' + close);
  assert.ok(find(r, 'E_A11Y_INVISIBLE_BLOCKER').some(d => d.box === '.close' && d.clickLook === true), JSON.stringify(r.diagnostics.map(d => `${d.code}(${d.box})`)));
});

test('an inherited cursor is not a target of its own, and a pointer box inside a control is the control', () => {
  // .icon inherits cursor: pointer from .close: only .close is the target.
  const inherited = run('<div class="box"><div class="overlay"></div><div class="close"><div class="icon"></div></div></div>',
    '.overlay{position:absolute;inset:0;z-index:10000;background:#000}' + close + '.icon{width:10px;height:10px;background:#f00}');
  assert.deepEqual([...new Set(find(inherited, 'E_A11Y_OCCLUDED').map(d => d.box))], ['.close']);
  // A pointer span inside a button: the button is the target, not the span.
  const inButton = run('<div class="box"><div class="overlay"></div><button class="close" aria-label="Close"><span class="icon"></span></button></div>',
    '.overlay{position:absolute;inset:0;z-index:10000;background:#000}' + close + '.icon{display:block;width:10px;height:10px;cursor:pointer;background:#f00}');
  assert.deepEqual([...new Set(find(inButton, 'E_A11Y_OCCLUDED').map(d => d.box))], ['.close']);
  assert.ok(find(inButton, 'E_A11Y_OCCLUDED').every(d => d.clickLook === undefined));
});

test('a cursor: pointer box does not count as a page control for the click trap', () => {
  // The overlay is the click-to-play surface: covering a pointer div is an occlusion, not a layer with no way out.
  const r = run('<div class="box"><div class="overlay"></div><div class="close"></div></div>',
    '.overlay{position:absolute;inset:0;z-index:10000;background:rgba(0,0,0,.8);cursor:pointer}' + close);
  assert.equal(find(r, 'E_A11Y_CLICK_TRAP').length, 0);
});

test('a frame the size of a click layer, painted above it, occludes it', () => {
  // A VPAID friendly iframe (z-index 100) over the click layer a verification wrapper adds to the same slot.
  const r = run('<div class="slot"><iframe class="f" title="ad" src="about:blank"></iframe><div class="click"></div></div>',
    '.slot{position:relative;height:180px;background:#000}.f{position:absolute;left:0;top:0;width:100%;height:100%;border:0;z-index:100}.click{position:absolute;top:0;left:0;width:100%;height:100%;cursor:pointer}');
  assert.ok(find(r, 'E_A11Y_OCCLUDED').some(d => d.box === '.click' && d.clickLook), JSON.stringify(r.diagnostics.map(d => `${d.code}(${d.box})`)));
});
