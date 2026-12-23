// Paint order of in-flow boxes (CSS 2 Appendix E): inside one stacking context, the backgrounds of in-flow,
// non-positioned block-level boxes paint (step 4) before any in-flow inline content, text included (step 7). A later
// block's background that reaches over earlier text (the text overflows its box into it) paints under that text, not
// over it. Flex and grid items paint atomically, like inline blocks, in tree order with the text: a later item (and
// what is inside it) does cover earlier text. Positioned boxes and stacking contexts paint after both.
// Hit testing is not painting: the later block's box takes the pointer over the earlier block's box away from its
// glyphs, so E_A11Y_OCCLUDED stays. Measured in Chromium, Firefox and WebKit (e2e/layout-in-flow-paint-order.spec.mjs).
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const css = `*{box-sizing:border-box;margin:0;padding:0}html,body{margin:0}
body{font:16px/20px sans-serif;color:#000;background:#fff;width:400px}
.a{height:0}
.t{height:20px;width:200px}
.b{height:60px;background:#c00}
`;
const pair = (inner = '', tag = 'p') => `<div class="a"><${tag} class="t"${tag === 'a' ? ' href="#x"' : ''}>Hello text</${tag}></div><div class="b">${inner}</div>`;
const run = (html, extra = '') => analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', css: css + extra, viewport: {min: 800, max: 800, height: {min: 600, max: 600}}, accessibility: true, integrity: true, boxes: {'.t': {minInlineSize: 1, intrinsicBlockSize: 20}}});
const textHidden = report => [...new Set(report.diagnostics.filter(d => d.box === '.t' && /^E_A11Y_(?:TEXT(?:_START|_LINE)?|FOCUS)_OBSCURED$/.test(d.code)).map(d => d.code))].sort();
const unknowns = report => report.diagnostics.filter(d => d.severity === 'unknown' && d.code !== 'U_A11Y_CONTRAST');

const shows = [
  ['a later block\'s background', pair()],
  ['a later flex container\'s own background', pair(), '.b{display:flex}'],
  ['a later grid container\'s own background', pair(), '.b{display:grid}'],
  ['the background of a plain block inside the later block', pair('<div class="d"></div>'), '.b{background:none}.d{height:60px;background:#00c}'],
  ['a later block-level button\'s background', '<div class="a"><p class="t">Hello text</p></div><button class="b"></button>', '.b{display:block;width:400px;border:0}'],
  ['a later block inside the same flex item', `<div class="w"><div class="i">${pair()}</div></div>`, '.w{display:flex;flex-direction:column}.i{flex:none}'],
  ['a later block, the text being relative (a positioned layer above in-flow content)', pair(), '.t{position:relative}'],
];
for (const [name, html, extra = ''] of shows) test(`earlier in-flow text paints over ${name}`, () => {
  const report = run(html, extra);
  assert.deepEqual(unknowns(report), []);
  assert.deepEqual(textHidden(report), []);
});

const hidden = [
  ['a later relative block (positioned: step 8)', pair(), '.b{position:relative}'],
  ['a later block with isolation: isolate (a stacking context)', pair(), '.b{isolation:isolate}'],
  ['a later flex item (painted atomically, in tree order)', `<div class="w">${pair()}</div>`, '.w{display:flex;flex-direction:column}.a,.b{flex:none}'],
  ['a block inside a later flex item', `<div class="w">${pair('<div class="d"></div>')}</div>`, '.w{display:flex;flex-direction:column}.a,.b{flex:none}.b{background:none}.d{height:60px;background:#00c}'],
];
for (const [name, html, extra] of hidden) test(`earlier in-flow text is hidden by ${name}`, () => {
  const report = run(html, extra);
  assert.deepEqual(unknowns(report), []);
  assert.deepEqual(textHidden(report), ['E_A11Y_TEXT_OBSCURED', 'E_A11Y_TEXT_START_OBSCURED']);
});

test('a block-level link under a later block: the text shows, but the later box takes the pointer off the glyphs', () => {
  const report = run(pair('', 'a'), '.t{display:block}');
  assert.deepEqual(textHidden(report), []);
  assert.ok(report.diagnostics.some(d => d.code === 'E_A11Y_OCCLUDED' && d.box === '.t' && d.cover === 'P/0/1'), JSON.stringify(report.diagnostics.map(d => d.code)));
});

test('a block-level link under a later relative block: hidden and covered', () => {
  const report = run(pair('', 'a'), '.t{display:block}.b{position:relative}');
  assert.deepEqual(textHidden(report), ['E_A11Y_FOCUS_OBSCURED', 'E_A11Y_TEXT_OBSCURED', 'E_A11Y_TEXT_START_OBSCURED']);
  assert.ok(report.diagnostics.some(d => d.code === 'E_A11Y_OCCLUDED' && d.box === '.t'));
});

test('inside one positioned layer the in-flow steps hold too: the later block\'s background is under the text', () => {
  const html = `<div class="r">${pair()}</div>`;
  assert.deepEqual(textHidden(run(html, '.r{position:relative}')), []);
  // A positioned layer inside it, holding the cover only, paints above.
  assert.deepEqual(textHidden(run(html, '.r,.b{position:relative}')), ['E_A11Y_TEXT_OBSCURED', 'E_A11Y_TEXT_START_OBSCURED']);
});

// Two texts: the earlier one overflows into a later box that holds the other text on an opaque background.
const two = (extra, wrap = false) => {
  const body = '<div class="a"><p class="t">Hello</p></div><div class="b"><p class="c">World</p></div>';
  return analyzeHTML(`<html lang="en"><body>${wrap ? `<div class="w">${body}</div>` : body}</body></html>`, {name: 'P', css: css + '.c{height:20px;width:200px}' + extra, viewport: {min: 800, max: 800, height: {min: 600, max: 600}}, accessibility: true, integrity: true,
    boxes: {'.t': {minInlineSize: 1, intrinsicBlockSize: 20}, '.c': {minInlineSize: 1, intrinsicBlockSize: 20}}});
};
const codes = (report, box) => [...new Set(report.diagnostics.filter(d => d.box === box && /COLLISION|OBSCURED/.test(d.code)).map(d => d.code))].sort();

test('a later block\'s text over earlier text on its background: both texts show, they collide', () => {
  const report = two('');
  assert.deepEqual(codes(report, '.t'), ['E_LAYOUT_TEXT_COLLISION']);
});

test('a later flex item\'s text on its opaque background over an earlier item\'s text: covered, not a collision', () => {
  const report = two('.w{display:flex;flex-direction:column}.a,.b{flex:none}', true);
  assert.deepEqual(codes(report, '.t'), ['E_A11Y_TEXT_OBSCURED', 'E_A11Y_TEXT_START_OBSCURED']);
  assert.ok(report.integrity.exempted.some(e => e.code === 'E_LAYOUT_TEXT_COLLISION' && /^occlusion: \.c paints on the opaque background of \.b/.test(e.reason)));
});
