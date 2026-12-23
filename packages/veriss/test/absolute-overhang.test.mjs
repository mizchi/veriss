// An absolute box that hangs out of its containing block (a dropdown under a short menu item, a cursor line over a
// timeline) is an authored overlay: that alone hides nothing. What harms the user is a consequence of the overhang:
// an ancestor clips it (overflow hidden / clip: the part outside is cut off), it grows a scroll container's scrollable
// overflow or the page's (an extra scrollbar, a horizontal page scroll), or it leaves the page where nobody can scroll
// to it (before the left or top edge). The errors name the clipping or scrolling ancestor, or the viewport.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const errors = r => r.diagnostics.filter(d => d.severity === 'error');
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message);
const codes = r => [...new Set(errors(r).map(d => d.code))].sort();

// The header popover of an admin dashboard: a 430px panel hung from the right edge of a 150px menu item.
const menu = (css = '', options = {}) => analyzeHTML(`<html lang="en"><body>
<header class="header"><ul class="menu"><li class="item"><div class="info"></div></li></ul></header>
<main class="main"></main></body></html>`, {name: 'P', css: `*{box-sizing:border-box;margin:0;padding:0}ul{list-style:none}
html,body{display:grid;grid-template-columns:minmax(0,1fr)}
.header{display:flex;justify-content:flex-end;height:81px;padding:20px;position:relative}
.menu{display:flex;justify-content:flex-end;width:100%}
.item{position:relative;width:150px;height:39px}
.info{position:absolute;top:37px;right:0;width:430px;height:514px}
.main{height:1200px}${css}`, viewport: {min: 1024, max: 1600, height: {min: 600, max: 1000}}, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}], ...options});

test('a popover hanging out of its menu item, unclipped and inside the page, is not an error', () => {
  const r = menu();
  assert.equal(r.status, 'verified', JSON.stringify([...unknowns(r), ...errors(r).map(d => d.message)]));
  assert.deepEqual(codes(r), []);
});

test('the same popover cut off by an overflow: hidden ancestor of its containing block is an error naming it', () => {
  const r = menu('.header{overflow:hidden}');
  assert.deepEqual(codes(r), ['E_LAYOUT_ABSOLUTE_CLIPPED'], JSON.stringify([...unknowns(r), ...errors(r).map(d => d.message)]));
  const clipped = errors(r).filter(d => d.code === 'E_LAYOUT_ABSOLUTE_CLIPPED');
  assert.ok(clipped.every(d => d.box === '.info' && d.container === '.header'), JSON.stringify(clipped));
  assert.ok(clipped.some(d => d.axis === 'block' && /\.header/.test(d.message)), JSON.stringify(clipped.map(d => d.message)));
});

test('the same popover hung from a menu item at the left edge leaves the page: an error naming the viewport', () => {
  const r = menu('.header,.menu{justify-content:flex-start}');
  assert.deepEqual(codes(r), ['E_LAYOUT_ABSOLUTE_START'], JSON.stringify(errors(r).map(d => d.message)));
  const start = errors(r).find(d => d.code === 'E_LAYOUT_ABSOLUTE_START');
  assert.equal(start.axis, 'inline');
  assert.equal(start.container, 'viewport');
  assert.match(start.message, /viewport/);
});

test('a popover reaching past the right edge of the viewport scrolls the page horizontally: an error', () => {
  const r = menu('.info{right:auto;left:0}');
  assert.deepEqual(codes(r), ['E_LAYOUT_ABSOLUTE_END'], JSON.stringify(errors(r).map(d => d.message)));
  const end = errors(r).find(d => d.code === 'E_LAYOUT_ABSOLUTE_END');
  assert.equal(end.axis, 'inline');
  assert.equal(end.container, 'viewport');
});

test('a popover that makes a page that fits the viewport taller (so it scrolls) is an error; on a long page it is not', () => {
  const short = menu('.main{height:100px}.info{height:900px}');
  assert.deepEqual(codes(short), ['E_LAYOUT_ABSOLUTE_END'], JSON.stringify(errors(short).map(d => d.message)));
  assert.equal(errors(short)[0].axis, 'block');
  // The page is already longer than the popover reaches: it adds no scrolling.
  assert.equal(menu('.info{height:900px}').status, 'verified');
});

test('a contract-free overhang is listed as an exempted overlay under integrity, not reported', () => {
  const r = menu('', {integrity: true});
  assert.deepEqual(codes(r), []);
  const exempted = r.integrity.exempted.filter(e => e.rule === 'absolute-overhang');
  assert.deepEqual([...new Set(exempted.map(e => e.box))], ['.info']);
  assert.deepEqual([...new Set(exempted.map(e => e.axis))].sort(), ['block', 'inline']);
});

// The timeline cursor of a production ad UI's editor: an absolute cursor line in a 20px row of a scroll container. At
// 10000px it grew the scroll container's scrollable overflow far past the content (an extra scrollbar range); fixed,
// it reaches 220px, inside the scroll container's 400px, and only overdraws the rows below on purpose.
const timeline = cursor => analyzeHTML(`<html lang="en"><body><div class="pane"><div class="wrap"><div class="caption"><div class="icon"></div>
<div class="time"><ul class="ruler"></ul><div class="cursor"></div></div></div><div class="detail"></div></div></div></body></html>`, {name: 'P', css: `*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%}
.pane{position:relative;min-width:714px;width:100%;height:400px}
.wrap{position:relative;z-index:0;height:100%;overflow:scroll}
.caption{display:flex}
.icon{display:flex;align-items:center;width:330px;padding:0 20px}
.time{display:flex;flex:1;min-width:0;position:relative;margin-left:10px;border-left:2px solid #333}
.ruler{flex:1 1 0;height:20px;position:relative;list-style:none}
.cursor{position:absolute;top:20px;left:0;z-index:1;width:19px;pointer-events:none;${cursor}}
.detail{position:relative;z-index:0;height:200px}`, viewport: {min: 1024, max: 1920, height: {min: 600, max: 1200}}, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}]});

test('a cursor line 10000px tall grows its scroll container: an error naming the scroll container', () => {
  const r = timeline('height:10000px');
  assert.deepEqual(codes(r), ['E_LAYOUT_ABSOLUTE_END'], JSON.stringify([...unknowns(r), ...errors(r).map(d => d.message)]));
  const end = errors(r).find(d => d.code === 'E_LAYOUT_ABSOLUTE_END');
  assert.equal(end.axis, 'block');
  assert.equal(end.container, '.wrap');
  assert.match(end.message, /\.wrap/);
});

test('the fixed cursor line (200px) overdraws the rows below inside the scroll container: not an error', () => {
  const r = timeline('height:200px');
  assert.equal(r.status, 'verified', JSON.stringify([...unknowns(r), ...errors(r).map(d => d.message)]));
});

test('a cursor that stays within content the scroll container already scrolls to adds nothing', () => {
  // 600px of rows below: the container scrolls anyway, and the cursor ends (at 520px) before the rows do.
  // (The contract lets .wrap scroll its rows.)
  const run = height => analyzeHTML('<html lang="en"><body><div class="wrap"><div class="row"><div class="cursor"></div></div><div class="rows"></div></div></body></html>', {name: 'P', boxes: {'.wrap': {overflowBlock: 'scroll'}}, css: `*{box-sizing:border-box;margin:0;padding:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}.wrap{height:300px;overflow:auto}.row{position:relative;height:20px}.cursor{position:absolute;top:20px;left:0;width:2px;height:${height}px}.rows{height:600px}`, viewport: {min: 400, max: 800, height: {min: 600, max: 900}}, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}]});
  const r = run(500);
  assert.equal(r.status, 'verified', JSON.stringify([...unknowns(r), ...errors(r).map(d => d.message)]));
  // Past the rows' end (620px) it grows the scroll range.
  assert.deepEqual(codes(run(700)), ['E_LAYOUT_ABSOLUTE_END']);
});

test('an overhang before the start of a scroll container cannot be scrolled to: an error', () => {
  const r = analyzeHTML('<html lang="en"><body><div class="wrap"><div class="row"><div class="tip"></div></div></div></body></html>', {name: 'P', css: '*{box-sizing:border-box;margin:0;padding:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}.wrap{height:300px;overflow:auto}.row{position:relative;height:20px;margin-top:40px}.tip{position:absolute;bottom:20px;left:0;width:20px;height:60px}', viewport: {min: 400, max: 800, height: {min: 600, max: 900}}, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}]});
  assert.deepEqual(codes(r), ['E_LAYOUT_ABSOLUTE_START'], JSON.stringify([...unknowns(r), ...errors(r).map(d => d.message)]));
  assert.equal(errors(r)[0].container, '.wrap');
});

// The real fixed timeline (20 rows): the cursor is as tall as the rows under a 23px playhead, so it
// ends 3px past the rows that already scroll (scrollHeight 731 with it, 728 without, Chromium). That growth is real but
// a few pixels of a range that exists anyway: a warning naming the container and the amount. Growing an existing range by
// more than the tolerance (24px), or making a container that fits its content scroll at all, stays an error.
const rows = (cursor, rowsHeight = 600) => analyzeHTML('<html lang="en"><body><div class="wrap"><div class="row"><div class="cursor"></div></div><div class="rows"></div></div></body></html>', {name: 'P', boxes: {'.wrap': {overflowBlock: 'scroll'}}, css: `*{box-sizing:border-box;margin:0;padding:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}.wrap{height:300px;overflow:auto}.row{position:relative;height:20px}.cursor{position:absolute;top:20px;left:0;width:2px;height:${cursor}px}.rows{height:${rowsHeight}px}`, viewport: {min: 400, max: 800, height: {min: 600, max: 900}}, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}]});

test('a cursor 3px past rows that already scroll grows the range a little: a warning, not an error', () => {
  const r = rows(603);
  assert.equal(r.status, 'verified', JSON.stringify(errors(r).map(d => d.message)));
  const warned = r.layoutWarnings.filter(w => w.code === 'W_LAYOUT_ABSOLUTE_SCROLL_GROWTH');
  assert.deepEqual(warned.map(w => [w.box, w.container, w.axis]), [['.cursor', '.wrap', 'block']]);
  assert.match(warned[0].message, /3px/);
  // 25px past the rows: beyond the tolerance, an error.
  assert.deepEqual(codes(rows(625)), ['E_LAYOUT_ABSOLUTE_END']);
});

test('a cursor that makes a container scroll whose rows fit is an error however small', () => {
  // Rows of 200px in a 300px container: the 300px cursor (ending at 320px) adds a 20px scroll range from nothing.
  assert.deepEqual(codes(rows(300, 200)), ['E_LAYOUT_ABSOLUTE_END']);
});
