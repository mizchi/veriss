import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// scroll-padding and scroll-margin move where the page scrolls a focused or targeted element, never the layout. A value
// other than px (calc() of rem, a var()) is read as px where it folds to one (rem against the root font size), and
// otherwise leaves only the scroll checks that read it Unknown, not the layout.
const run = (css, options = {}) => analyzeHTML('<html lang="en"><body><header class="h"></header><div class="gap"></div><button class="b" aria-label="Go"></button><div class="tall"></div></body></html>', {
  name: 'P', accessibility: true, defaultFontSize: 16, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}], viewport: {min: 320, max: 800, height: {min: 600, max: 600}},
  css: `body{margin:0}.h{position:fixed;top:0;left:0;width:100%;height:60px;background:#333}.gap{display:block;height:1000px}.b{appearance:none;display:block;width:80px;height:40px;padding:0;border:0;background:#246;color:#fff}.tall{display:block;height:2000px}${css}`, ...options});
const codes = r => r.diagnostics.filter(d => d.severity !== 'info').map(d => d.code);
const under = r => r.diagnostics.filter(d => d.code === 'E_A11Y_FOCUS_SCROLLED_UNDER').length;
const scrollUnknown = r => r.diagnostics.some(d => d.code === 'U_A11Y_SCROLL_PADDING');
const layoutUnknown = r => r.diagnostics.some(d => d.severity === 'unknown' && /^U_LAYOUT/.test(d.code));

test('a calc() of rem and px in scroll-padding folds to px against the root font size', () => {
  assert.equal(under(run('')), 1, JSON.stringify(codes(run(''))));
  // 2.5rem + 20px = 60px: the bar's height, the button is scrolled out from under it.
  const r = run('html{scroll-padding-top:calc(2.5rem + 20px)}');
  assert.equal(layoutUnknown(r), false, JSON.stringify(codes(r)));
  assert.equal(under(r), 0, JSON.stringify(codes(r)));
  assert.equal(scrollUnknown(r), false);
  // 1rem: too little.
  assert.equal(under(run('html{scroll-padding-top:calc(1rem + 0px)}')), 1);
  // Through a custom property, as a stylesheet writes it.
  const custom = run(':root{--h:3.5rem}html{scroll-padding-top:calc(var(--h) + 0.25rem)}');
  assert.equal(under(custom), 0, JSON.stringify(codes(custom)));
  assert.equal(scrollUnknown(custom), false, JSON.stringify(codes(custom)));
});

test('scroll-margin in rem on the target folds the same way', () => {
  const margin = run('.b{scroll-margin-top:3.75rem}');
  assert.equal(under(margin), 0);
  assert.equal(scrollUnknown(margin), false);
  assert.equal(under(run('.b{scroll-margin-top:calc(1rem + 1px)}')), 1);
});

test('a scroll length that does not fold leaves the scroll check Unknown, not the layout', () => {
  for (const css of ['html{scroll-padding-top:10vh}', '.b{scroll-margin-top:5%}', 'html{scroll-padding-top:calc(10vh + 1rem)}']) {
    const r = run(css);
    assert.equal(layoutUnknown(r), false, `${css} ${JSON.stringify(codes(r))}`);
    assert.equal(under(r), 0, css);
    assert.ok(r.diagnostics.some(d => d.code === 'U_A11Y_SCROLL_PADDING'), `${css} ${JSON.stringify(codes(r))}`);
  }
});

test('the root\'s own rem off the default font size stays Unknown (WebKit takes it as 16px there)', () => {
  const r = run('html{font-size:10px;scroll-padding-top:6rem}');
  assert.equal(layoutUnknown(r), false, JSON.stringify(codes(r)));
  assert.equal(scrollUnknown(r), true, JSON.stringify(codes(r)));
  // On another box the root's size holds in every browser: 6rem of a 10px root is 60px.
  assert.equal(scrollUnknown(run('html{font-size:10px}.b{scroll-margin-top:6rem}')), false);
  assert.equal(under(run('html{font-size:10px}.b{scroll-margin-top:6rem}')), 0);
});

// Found in review (#149).
test('a bottom side that does not fold leaves the scroll check Unknown too (it used to throw)', () => {
  for (const css of ['.b{scroll-margin-bottom:1em}', 'html{scroll-padding-bottom:10vh}', '.b{scroll-margin:1rem 0 1em}', 'html{scroll-padding:0 0 calc(1rem + 1vh)}']) {
    const r = run(css);
    assert.equal(layoutUnknown(r), false, css);
    assert.equal(scrollUnknown(r), true, `${css} ${JSON.stringify(codes(r))}`);
  }
});

test('a negative scroll-padding, which the browsers drop, is not read as a length', () => {
  for (const css of ['html{scroll-padding-top:-1rem}', 'html{scroll-padding-top:-16px}']) {
    const r = run(css);
    assert.equal(r.status, 'unknown', css);
    assert.equal(under(r), 0, css);
  }
  // Inside calc() a negative result is clamped to 0 (not dropped): read as 0.
  assert.equal(under(run('html{scroll-padding-top:calc(-1rem)}')), 1);
});
