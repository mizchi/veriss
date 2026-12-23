// A fragment given to the HTML adapter (no <html>) is the content of a document's body: in a browser the body (auto
// height) grows with it and the viewport scrolls, so the fragment root taller than the viewport is the page scroll, not
// an overflow of the root (measured in Chromium, Firefox and WebKit: e2e/layout-fragment-page.spec.mjs). The stylesheet's
// html/body rules do not apply to a fragment; the report's assumptions say so. A box tree passed to analyzeLayout keeps
// the component contract: its root must fit the host (the viewport less hostBlockInset).
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';
import {analyzeLayout} from '../src/index.mjs';

const overlay = [{name: 'overlay', inlineSize: 0, blockSize: 0}];
const classic = [{name: 'classic', inlineSize: 15, blockSize: 15}];
const viewport = {min: 320, max: 1200, height: {min: 500, max: 800}};
const errors = report => report.diagnostics.filter(d => d.severity === 'error').map(d => `${d.code} ${d.box} ${d.axis ?? ''}`.trim());
const unknowns = report => report.diagnostics.filter(d => d.severity === 'unknown').map(d => d.code);
const run = (html, css, options = {}) => analyzeHTML(html, {name: 'P', css, viewport, integrity: true, ...options});

// A full-width wrapper around a centered frame taller than the shortest viewport (min-height: 100vh, flex centering).
const framed = '<div class="wrapper"><div class="stage"><div class="frame"></div></div></div>';
const framedCss = '*{box-sizing:border-box}html,body{margin:0;height:100%}.wrapper{width:100%;position:relative}'
  + '.stage{min-height:100vh;display:flex;align-items:center;justify-content:center}.frame{width:300px;height:700px;flex-shrink:0}';

test('a fragment root taller than the viewport is the page scroll (overlay scrollbar): no E_LAYOUT_ITEM_SIZE', () => {
  const report = run(framed, framedCss, {scrollbars: overlay});
  assert.deepEqual(errors(report), []);
  assert.equal(report.status, 'verified', JSON.stringify(report.diagnostics));
  assert.deepEqual(report.pageScroll, {fits: true, overflows: true, stable: false});
  // The same with a plain tall child.
  const tall = run('<div class="w"><div class="t"></div></div>', '.w{width:100%}.t{height:900px}', {scrollbars: overlay});
  assert.deepEqual(errors(tall), []);
  assert.deepEqual(tall.pageScroll, {fits: false, overflows: true, stable: false});
});

test('with a classic scrollbar a tall fragment is Unknown (as a tall document is); without the scrollbars option the root keeps the host contract', () => {
  // Without a declared scrollbar the page scroll cannot be laid out (the scrollbar's width is not known): the root is
  // held to the viewport's height as before, so the rest of the page is still checked.
  const none = run(framed, framedCss);
  assert.deepEqual(errors(none), ['E_LAYOUT_ITEM_SIZE .wrapper block']);
  assert.ok(!unknowns(none).includes('U_LAYOUT_SCROLLBAR'), JSON.stringify(none.diagnostics));
  const narrowed = run(framed, framedCss, {scrollbars: classic});
  assert.deepEqual(errors(narrowed), []);
  const message = narrowed.diagnostics.find(d => d.code === 'U_LAYOUT_SCROLLBAR')?.message ?? '';
  assert.match(message, /fragment/, message);
  // A fragment that fits every viewport.
  const fits = run('<div class="w"><div class="t"></div></div>', '.w{width:100%}.t{height:100px}', {scrollbars: classic});
  assert.equal(fits.status, 'verified', JSON.stringify(fits.diagnostics));
  assert.deepEqual(fits.pageScroll, {fits: true, overflows: false, stable: false});
});

test('a body root (input starting with <body>) is page content too', () => {
  const report = analyzeHTML('<body><div class="t"></div></body>', {name: 'P', css: 'body{margin:0}.t{height:900px}', viewport, integrity: true, scrollbars: overlay});
  assert.deepEqual(errors(report), []);
  assert.equal(report.pageScroll?.overflows, true);
});

test('real overflows in a fragment are still caught', () => {
  // A child taller than its fixed-height, clipping parent.
  const clipped = run('<div class="w"><div class="box"><div class="t"></div></div></div>', '.box{height:100px;overflow:hidden}.t{height:200px}', {scrollbars: overlay});
  assert.ok(errors(clipped).some(e => e.startsWith('E_LAYOUT_ITEM_SIZE .t block') || e.startsWith('E_LAYOUT_TRACKS .box')), JSON.stringify(errors(clipped)));
  // A root wider than the viewport.
  const wide = run('<div class="w"></div>', '.w{width:500px;height:10px}', {scrollbars: overlay});
  assert.ok(errors(wide).includes('E_LAYOUT_ITEM_SIZE .w inline'), JSON.stringify(errors(wide)));
  // A fixed-height root that clips its content.
  const fixed = run('<div class="w"><div class="t"></div></div>', '.w{height:100px;overflow:hidden}.t{height:200px}', {scrollbars: overlay});
  assert.ok(errors(fixed).length > 0, JSON.stringify(fixed.diagnostics));
});

test('a box tree root keeps the component contract: it must fit its host', () => {
  const tree = {tag: 'div', classes: ['w'], children: [{tag: 'div', classes: ['t']}]};
  const report = analyzeLayout(tree, {name: 'P', css: '.w{width:100%}.t{height:900px}', viewport, integrity: true, scrollbars: overlay});
  assert.ok(report.diagnostics.some(d => d.code === 'E_LAYOUT_ITEM_SIZE' && d.axis === 'block'), JSON.stringify(report.diagnostics));
  // pageContent on the root opts a box tree into the fragment's page semantics.
  const page = analyzeLayout({...tree, pageContent: true}, {name: 'P', css: '.w{width:100%}.t{height:900px}', viewport, integrity: true, scrollbars: overlay});
  assert.equal(page.status, 'verified', JSON.stringify(page.diagnostics));
});

test('html/body rules in the stylesheet of a fragment are named in the assumptions', () => {
  const report = run(framed, framedCss, {scrollbars: overlay});
  const note = report.assumptions.find(a => /html, ?body|html\/body/.test(a));
  assert.ok(note, JSON.stringify(report.assumptions));
  assert.match(note, /not applied/);
  // No such rule: no note. A whole document: no note.
  assert.ok(!run('<div class="w"></div>', '.w{height:10px}').assumptions.some(a => /html\/body/.test(a)));
  const doc = analyzeHTML(`<html lang="en"><body>${framed}</body></html>`, {name: 'P', css: framedCss, viewport, integrity: true, scrollbars: overlay});
  assert.ok(!doc.assumptions.some(a => /html\/body/.test(a)));
});

test('a body root applies its own body rules: only the html rules are named', () => {
  const report = analyzeHTML('<body><div class="t"></div></body>', {name: 'P', css: 'html{font-size:16px}body{margin:0}.t{height:10px}', viewport, integrity: true});
  const note = report.assumptions.find(a => /html\/body/.test(a));
  assert.ok(note);
  assert.ok(note.includes('(html)'), note);
});
