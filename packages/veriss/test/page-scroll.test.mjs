// Checklist E1: the report says whether the page fits the viewport and whether it overflows it, over the viewport
// range (pageScroll), so a caller that analyses several states can tell when a state change makes the scrollbar appear.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const g = 'display:grid;grid-template-columns:minmax(0,1fr)';
const scroll = (height, extra = '', vh = {min: 300, max: 300}) => analyzeHTML('<html lang="en"><body><div class="a"></div></body></html>', {name: 'P', css: `*{margin:0}html,body{${g}}.a{height:${height}}${extra}`, viewport: {min: 400, max: 400, height: vh}, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}]}).pageScroll;

test('pageScroll tells whether the page fits and whether it overflows', () => {
  assert.deepEqual(scroll('100px'), {fits: true, overflows: false, stable: false});
  assert.deepEqual(scroll('500px'), {fits: false, overflows: true, stable: false});
  // Across a range of viewport heights: both.
  assert.deepEqual(scroll('400px', '', {min: 300, max: 600}), {fits: true, overflows: true, stable: false});
  // scrollbar-gutter: stable or overflow-y: scroll on html keeps the gutter either way.
  assert.equal(scroll('100px', 'html{scrollbar-gutter:stable}').stable, true);
  assert.equal(scroll('100px', 'html{overflow-y:scroll}').stable, true);
  // overflow: hidden never shows one.
  assert.equal(scroll('500px', 'html{overflow:hidden}').stable, true);
});

// html, body { height: 100% } with a longer page: the content passes body's (and html's) box, and the viewport scrolls
// to it (body's overflow goes to html's, html's to the viewport's), as in the browser (e2e/layout-page-scroll): an
// ordinary long page, not an overflow. With html's overflow hidden it cannot be scrolled to, and stays an error; a body
// that paints its own box (a border, or a background beside html's) would be seen cut at the viewport's height.
const page = (css, scrollbars = [{name: 'overlay', inlineSize: 0, blockSize: 0}]) => analyzeHTML('<html lang="en"><body><div class="w"><div class="long"></div></div></body></html>',
  {name: 'P', css: `*{margin:0}${css}.long{height:900px}`, viewport: {min: 400, max: 400, height: {min: 600, max: 600}}, integrity: true, scrollbars});
const errors = report => report.diagnostics.filter(f => f.severity === 'error').map(f => `${f.code} ${f.box}`);

test('html, body { height: 100% } with a page longer than the viewport is the page scroll, not an overflow', () => {
  for (const css of ['html,body{height:100%}', 'html{height:100%}', 'html{height:100%}body{height:600px}', 'html,body{height:100%}html{overflow-y:auto}',
    'html,body{height:100%}body{background:#eee}', 'html,body{height:100%}html{background:#eee}', 'html,body{height:100%}body{display:flex;flex-direction:column}']) {
    const report = page(css);
    assert.deepEqual(errors(report), [], css);
    assert.deepEqual(report.pageScroll, {fits: false, overflows: true, stable: false}, css);
  }
  // Content that stays inside the viewport while passing body's box: no scroll.
  const short = analyzeHTML('<html lang="en"><body><div class="long"></div></body></html>', {name: 'P', css: '*{margin:0}html{height:100%}body{height:100px}.long{height:300px}',
    viewport: {min: 400, max: 400, height: {min: 600, max: 600}}, integrity: true, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}]});
  assert.deepEqual(errors(short), []);
  assert.deepEqual(short.pageScroll, {fits: true, overflows: false, stable: false});
  // A classic scrollbar appears and narrows the page, which is laid out only for html's explicit overflow-y: Unknown.
  const classic = page('html,body{height:100%}', [{name: 'classic', inlineSize: 15, blockSize: 15}]);
  assert.deepEqual(errors(classic), []);
  assert.ok(classic.diagnostics.some(d => d.code === 'U_LAYOUT_SCROLLBAR'), JSON.stringify(classic.diagnostics));
});

test('the page scroll does not excuse a clipped root, a painted body or a box below body', () => {
  assert.ok(errors(page('html,body{height:100%}html{overflow:hidden}')).includes('E_LAYOUT_TRACKS body@P/0'));
  assert.ok(errors(page('html,body{height:100%}html{background:#fff}body{background:#eee}')).includes('E_LAYOUT_TRACKS body@P/0'));
  assert.ok(errors(page('html,body{height:100%}body{border-bottom:1px solid}')).includes('E_LAYOUT_TRACKS body@P/0'));
  // Centered in body, the content passes body's start as well, above the page.
  assert.ok(errors(page('html,body{height:100%}body{display:flex;flex-direction:column;justify-content:center}')).some(e => e.startsWith('E_LAYOUT_TRACKS body')));
  // #app { height: 100% }: its own box ends at the viewport's height (its background would be cut there).
  assert.ok(errors(page('html,body,.w{height:100%}')).includes('E_LAYOUT_TRACKS .w'));
});
