// What a cover hides is decided against the content it lies over, not against the box that holds it. Inside one
// stacking context the backgrounds of in-flow, non-positioned block-level boxes paint (CSS 2 Appendix E step 4) before
// all in-flow text (step 7), so a later block's background that reaches over a scroll container's end does not hide the
// text inside it (E_A11Y_SCROLL_END_COVERED, U_A11Y_SCROLLED_COVER), and a later block's background over an inert
// control's text leaves the control shown (W_A11Y_INERT_SHOWN). A positioned box, a stacking context, or a flex or grid
// item does paint over the text; a later block's background does paint over an earlier box's background.
// Measured in Chromium, Firefox and WebKit (e2e/layout-scroll-end-paint-order.spec.mjs). WebKit paints the content of a
// scroll container that scrolls above in-flow content (as a layer of its own): there a later flex item, or a later
// block over a box without text, hides nothing; Chromium and Firefox follow CSS 2, as the check does.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const css = `*{margin:0;padding:0;box-sizing:border-box}html,body{background:#fff}body{width:400px;font:16px/20px sans-serif;color:#000}
.a{height:60px}
.list{overflow-y:auto;height:100px;width:300px}
.i{height:20px;width:200px}
.cover{height:40px;width:300px;background:#c00}
`;
// The scroll container is 100px tall in a 60px box: the later cover lies over its last 40px.
const scroller = (last = '<p class="i last">Last</p>') => `<main><div class="a"><div class="list"><p class="i">One</p><p class="i">Two</p><p class="i">Three</p><p class="i">Four</p><p class="i">Five</p><p class="i">Six</p>${last}</div></div><div class="cover"></div></main>`;
const run = (html, extra = '') => analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', css: css + extra, viewport: {min: 800, max: 800, height: {min: 600, max: 600}}, accessibility: true, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}], scrollIntent: 'css', boxes: {'.i': {minInlineSize: 0, intrinsicBlockSize: 20}}});
const endCovered = report => report.diagnostics.some(d => d.code === 'E_A11Y_SCROLL_END_COVERED' && d.box.endsWith('.last'));
const scrolledText = report => report.diagnostics.filter(d => d.code === 'U_A11Y_SCROLLED_COVER' && d.rule === 'text-start-obscured');
const unknowns = report => report.diagnostics.filter(d => d.severity === 'unknown' && !['U_A11Y_CONTRAST', 'U_A11Y_SCROLLED_COVER', 'U_A11Y_TARGET_SIZE'].includes(d.code));

const shows = [
  ['a later block\'s background', scroller()],
  ['a later block\'s background, the text being relative', scroller(), '.last{position:relative}'],
  ['a later block\'s background, the items being flex items of the scroll container', scroller(), '.list{display:flex;flex-direction:column}.list>.i{flex:none}'],
  ['a later block\'s background, the target a block link', scroller('<a class="i last" href="#x">Last</a>'), '.last{display:block}'],
  ['a later block, the scroll container relative', scroller(), '.list{position:relative}'],
];
for (const [name, html, extra = ''] of shows) test(`scroll-end: text at the end of a scroll container shows over ${name}`, () => {
  const report = run(html, extra);
  assert.deepEqual(unknowns(report), []);
  assert.equal(endCovered(report), false);
  assert.deepEqual(scrolledText(report), [], 'no text inside the scroll container is under the cover');
});

const hidden = [
  ['a later relative block (positioned: step 8)', scroller(), '.cover{position:relative}'],
  ['a later block with isolation: isolate (a stacking context)', scroller(), '.cover{isolation:isolate}'],
  ['a later flex item (painted atomically, in tree order)', scroller(), 'main{display:flex;flex-direction:column}.a,.cover{flex:none}'],
  ['a later block\'s background, over a focusable box without text', scroller('<div class="i last" tabindex="0"></div>'), '.last{background:#0c0}'],
];
for (const [name, html, extra] of hidden) test(`scroll-end: the end of a scroll container is hidden by ${name}`, () => {
  const report = run(html, extra);
  assert.deepEqual(unknowns(report), []);
  assert.equal(endCovered(report), true);
});

test('scroll-end: the text Unknown stays for a cover that paints over the text', () => {
  assert.notDeepEqual(scrolledText(run(scroller(), '.cover{position:relative}')), []);
});

// An inert control: shown (W_A11Y_INERT_SHOWN) unless something that is not inert paints over it.
const inertCSS = `*{box-sizing:border-box;margin:0;padding:0}html,body{margin:0}
body{font:16px/20px sans-serif;color:#000;background:#fff;width:400px}
.a{height:0}
.t{display:block;height:20px;width:200px;border:0;background:none;font:inherit;text-align:left;appearance:none}
.b{height:60px;background:#c00}
`;
const inertPair = '<div class="a"><button class="t" type="button" inert>Hello text</button></div><div class="b"></div>';
const inertShown = (html, extra) => analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', css: inertCSS + extra, viewport: {min: 800, max: 800, height: {min: 600, max: 600}}, accessibility: true, boxes: {'.t': {minInlineSize: 1, intrinsicBlockSize: 20}}})
  .accessibility.warnings.some(w => w.code === 'W_A11Y_INERT_SHOWN' && w.box === '.t');
for (const [name, html, extra, shown] of [
  ['a later block\'s background', inertPair, '', true],
  ['nothing', inertPair, '.b{background:none}', true],
  ['a later relative block', inertPair, '.b{position:relative}', false],
  ['a later flex item', `<div class="w">${inertPair}</div>`, '.w{display:flex;flex-direction:column}.a,.b{flex:none}', false],
]) test(`inert-shown: an inert button's text under ${name} is ${shown ? 'shown' : 'hidden'}`, () => {
  assert.equal(inertShown(html, extra), shown);
});
