// The HTML adapter's style attributes: each element's declarations are element-attached in the cascade (they beat
// every selector and layer and lose only to an !important they do not match). The attribute is parsed as a declaration
// list, as the browser parses it: a brace or a rule inside it never reaches other elements, and what the browser drops
// is dropped (and reported) here. Measured in Chromium, Firefox and WebKit (e2e/layout-style-attribute.spec.mjs).
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML, htmlBoxTree} from '../src/html.mjs';

const reset = '*{box-sizing:border-box;margin:0;padding:0}.g{display:grid;grid-template-columns:minmax(0,1fr)}';
const run = (html, css = '') => analyzeHTML(html, {name: 'P', css: reset + css, viewport: {min: 320, max: 1200, height: {min: 300, max: 600}}});
const size = (report, box, viewport = 500) => {
  const row = report.sizes.find(s => s.box === box && s.range.min <= viewport && viewport <= s.range.max);
  assert.ok(row, `${box} at ${viewport}: ${JSON.stringify(report.diagnostics)}`);
  const v = text => Number(String(text).split('/').map(Number).reduce((a, b) => a / b));
  const at = affine => v(affine.coefficient) * viewport + v(affine.constant);
  return [at(row.inlineSize), row.blockSize && at(row.blockSize)];
};
const verified = report => assert.equal(report.status, 'verified', JSON.stringify(report.diagnostics));
const warnings = (report, code) => (report.layoutWarnings ?? []).filter(w => w.code === code);

test('the HTML adapter keeps the style attribute as the element\'s inline style', () => {
  const {tree} = htmlBoxTree('<div class="g" style="inline-size: 300px"><p style="">x</p><span>y</span></div>');
  assert.equal(tree.inlineStyle, 'inline-size: 300px');
  assert.equal(tree.children[0].inlineStyle, '');
  assert.equal(tree.children[1].inlineStyle, undefined);
  // Not a rendering attribute the adapter cannot model.
  assert.equal(tree.adapterUnknowns, undefined);
});

test('style attribute widths and heights decide the layout', () => {
  const report = run('<div class="g"><div class="a" style="inline-size: 120px; block-size: 30px"></div><div class="b" style="height:12px;width:50%"></div></div>');
  verified(report);
  assert.deepEqual(size(report, '.a'), [120, 30]);
  assert.deepEqual(size(report, '.b'), [250, 12]);
  assert.deepEqual(size(report, '.g'), [500, 42]);
});

test('a style attribute beats every selector and layer, and loses only to an !important it does not match', () => {
  const report = run('<div class="g"><div class="a" style="block-size: 30px"></div><div class="b" id="b" style="block-size: 31px"></div><div class="c" style="block-size: 10px !important"></div><div class="d" style="block-size: 11px !important"></div></div>',
    '@layer base{.a{block-size:80px !important}}#b{block-size:70px}.a{block-size:60px}.c{block-size:40px !important}@layer base{.d{block-size:41px !important}}');
  verified(report);
  // A layered !important beats the attribute's normal value; an id rule does not; the attribute's !important beats an
  // author !important, layered or not.
  assert.deepEqual(['.a', '#b', '.c', '.d'].map(box => size(report, box)[1]), [80, 31, 10, 11]);
});

test('custom properties set in a style attribute reach the sheet\'s var(), on the element and its descendants', () => {
  const report = run('<div class="g" style="--h: 33px; --w: 40px"><div class="a" style="--w: 120px"></div><div class="b"></div><div class="c" style="block-size: var(--h)"></div></div>',
    '.a,.b{inline-size:var(--w);block-size:var(--h)}');
  verified(report);
  assert.deepEqual(size(report, '.a'), [120, 33]);
  assert.deepEqual(size(report, '.b'), [40, 33]);
  assert.deepEqual(size(report, '.c'), [500, 33]);
});

test('an invalid declaration in a style attribute is dropped like the browser and reported like one in the sheet', () => {
  const report = run('<div class="g"><div class="a" style="block-size: 12; inline-size: 40px"></div><div class="b" style="block-size: 14px !imprtant"></div><div class="c" style="display: blok; block-size: 15px"></div></div>',
    '.a,.b,.c{block-size:20px}');
  verified(report);
  assert.deepEqual(size(report, '.a'), [40, 20]);
  assert.deepEqual(size(report, '.b'), [500, 20]);
  assert.deepEqual(size(report, '.c'), [500, 15]);
  const [unitless] = warnings(report, 'W_CSS_UNITLESS_LENGTH');
  assert.ok(unitless, JSON.stringify(report.layoutWarnings));
  assert.equal(unitless.selector, '.a [style]');
  assert.match(unitless.css[0].file, /\.a style attribute/);
  assert.equal(warnings(report, 'W_CSS_IMPORTANT_TYPO')[0]?.selector, '.b [style]');
  assert.equal(warnings(report, 'W_CSS_KEYWORD_INVALID')[0]?.selector, '.c [style]');
});

test('notes that need the whole sheet are not taken from a style attribute alone', () => {
  // The attribute is parsed as `* { … }` on its own: an animation naming the sheet's @keyframes is not missing, and
  // box-sizing on one element is not the universal rule W_CSS_BOX_SIZING_NOT_INHERITED is about.
  const report = run('<div class="g"><div class="a" style="animation: spin 1s infinite; box-sizing: border-box; block-size: 10px"></div></div>', '@keyframes spin{to{opacity:.5}}');
  assert.deepEqual(warnings(report, 'W_CSS_KEYFRAMES_MISSING'), []);
  assert.deepEqual(warnings(report, 'W_CSS_BOX_SIZING_NOT_INHERITED'), []);
});

test('braces and rules in a style attribute never reach other elements: the browser drops them', () => {
  // A } in a declaration makes it invalid up to the next ;. An at-rule ends after its block; a nested rule (or anything
  // else that is not a declaration) is dropped up to the next ;. Measured in Chromium, Firefox and WebKit.
  const report = run('<div class="g"><div class="a" style="block-size:10px}.b{block-size:99px"></div><div class="b"></div>'
    + '<div class="c" style="block-size: 11px; @media (min-width: 1px){block-size: 99px} inline-size: 40px"></div>'
    + '<div class="d" style="block-size: 12px; &amp;:hover{block-size: 50px} inline-size: 40px"></div>'
    + '<div class="e" style="block-size: 13px; &amp; .x{block-size: 50px}; inline-size: 40px"></div>'
    + '<div class="f" style="block-size: 14px; {inline-size: 40px}; block-size: 18px"></div></div>',
  '.a,.b,.c,.d,.e,.f{block-size:20px}');
  verified(report);
  assert.deepEqual(size(report, '.a'), [500, 20]);
  assert.deepEqual(size(report, '.b'), [500, 20]);
  assert.deepEqual(size(report, '.c'), [40, 11]);
  assert.deepEqual(size(report, '.d'), [500, 12]);
  assert.deepEqual(size(report, '.e'), [40, 13]);
  assert.deepEqual(size(report, '.f'), [500, 18]);
  const dropped = warnings(report, 'W_CSS_STYLE_ATTRIBUTE_DROPPED');
  assert.deepEqual(dropped.map(w => w.selector), ['.a [style]', '.c [style]', '.d [style]', '.e [style]', '.f [style]']);
  assert.match(dropped[0].message, /block-size:10px\}\.b\{block-size:99px/);
});

test('url(), strings and entities in a style attribute', () => {
  const report = run('<div class="g"><div class="a" style="background-image: url(&quot;a;b}.png&quot;); block-size: 15px"></div>'
    + '<div class="b" style="background: url(a;b) no-repeat; block-size: 16px"></div>'
    + '<div class="c" style="content: \'}\'; block-size&#58; 17px"></div></div>', '.a,.b,.c{block-size:20px}');
  verified(report);
  assert.deepEqual(['.a', '.b', '.c'].map(box => size(report, box)[1]), [15, 16, 17]);
  assert.deepEqual(warnings(report, 'W_CSS_STYLE_ATTRIBUTE_DROPPED'), []);
});

test('comments in a style attribute, closed or running to its end, are whitespace', () => {
  const report = run('<div class="g"><div class="a" style="block-size: 12px; /* x */ inline-size: 40px"></div><div class="b" style="block-size: 13px; /* x"></div></div>', '.a,.b{block-size:20px}');
  verified(report);
  assert.deepEqual(size(report, '.a'), [40, 12]);
  assert.deepEqual(size(report, '.b'), [500, 13]);
});

test('an empty style attribute, and one that reads "dynamic", is static HTML: nothing is Unknown', () => {
  const report = run('<div class="g"><div class="a" style=""></div><div class="b" style="  ;; "></div><div class="c" style="dynamic"></div></div>', '.a,.b,.c{block-size:20px}');
  verified(report);
  assert.deepEqual(['.a', '.b', '.c'].map(box => size(report, box)[1]), [20, 20, 20]);
  // "dynamic" is a declaration with no colon: the browser drops it.
  assert.equal(warnings(report, 'W_CSS_STYLE_ATTRIBUTE_DROPPED')[0]?.selector, '.c [style]');
});

test('a style attribute\'s inherited values reach the element\'s pseudo-elements', () => {
  const report = run('<div class="g"><div class="a" style="font-size: 20px"></div></div>',
    '.a{position:relative;block-size:50px}.a::before{content:"";position:absolute;top:0;left:0;inline-size:1em;block-size:2em}');
  verified(report);
  assert.deepEqual(size(report, '.a::before'), [20, 40]);
});

test('the scroll-zero re-layout sees an overflow set by a style attribute', () => {
  // A popover hanging out of its menu item inside a header the attribute makes a scroll (or clipping) container: judged
  // at scroll offset 0 as with the sheet (the re-layout runs although the sheet never says overflow).
  const menu = (style, css = '') => analyzeHTML(`<html lang="en"><body><header class="header"${style}><ul class="menu"><li class="item"><div class="info"></div></li></ul></header><main class="main"></main></body></html>`,
    {name: 'P', css: `*{box-sizing:border-box;margin:0;padding:0}ul{list-style:none}html,body{display:grid;grid-template-columns:minmax(0,1fr)}
.header{display:flex;justify-content:flex-end;height:81px;padding:20px;position:relative}.menu{display:flex;justify-content:flex-end;width:100%}
.item{position:relative;width:150px;height:39px}.info{position:absolute;top:37px;right:0;width:430px;height:514px}.main{height:1200px}${css}`,
    viewport: {min: 1024, max: 1600, height: {min: 600, max: 1000}}, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}]});
  for (const [overflow, code] of [['auto', 'E_LAYOUT_ABSOLUTE_END'], ['hidden', 'E_LAYOUT_ABSOLUTE_CLIPPED']]) {
    const viaSheet = menu('', `.header{overflow:${overflow}}`), viaAttribute = menu(` style="overflow: ${overflow}"`);
    assert.deepEqual(viaAttribute.diagnostics.map(d => d.code), [code], JSON.stringify(viaAttribute.diagnostics.map(d => d.message)));
    assert.deepEqual(viaAttribute.diagnostics.map(d => [d.code, d.axis, d.container]), viaSheet.diagnostics.map(d => [d.code, d.axis, d.container]));
  }
});

test('a style attribute on an inline svg\'s shape: its fill and stroke are read, other declarations stay Unknown', () => {
  const paint = html => htmlBoxTree(html).tree.svgSize.paint;
  // A shape's style beats its presentation attribute.
  assert.deepEqual(paint('<svg viewBox="0 0 10 10"><path fill="#000" style="fill: #fff"/><path style="fill:#fff;stroke-width:2"/></svg>'), {shapeFill: '#fff', fillSet: true, shapes: 2});
  assert.equal(paint('<svg viewBox="0 0 10 10"><path style="stroke: red !important"/></svg>').shapeStroke, 'red');
  // Declarations that change what is drawn other than the color (opacity, display, a var()) are not read.
  assert.equal(paint('<svg viewBox="0 0 10 10"><path style="fill: #fff; opacity: .5"/></svg>').shapeFill, 'dynamic');
  assert.equal(paint('<svg viewBox="0 0 10 10"><path style="fill: var(--c)"/></svg>').shapeFill, 'dynamic');
  assert.equal(paint('<svg viewBox="0 0 10 10"><path style="display: none"/></svg>').shapeFill, 'dynamic');
});
