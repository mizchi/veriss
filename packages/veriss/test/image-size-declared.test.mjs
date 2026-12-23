import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// E_LAYOUT_IMAGE_SIZE_UNDECLARED: every rendered img (an img in a picture too) and video declares its size before its
// file loads: both a width and a height, or one of them and an aspect-ratio. A declaration policy, not a layout-shift
// computation: it holds whether or not the file's size is known (no images option needed).
// Declared: a CSS width/height (inline-size/block-size) other than auto and the content keywords (px, %, vw, rem, em,
// calc(), …), a CSS aspect-ratio other than auto, the width/height attributes (presentational hints, so an author
// width/height/aspect-ratio overrides them), and both attributes give aspect-ratio: auto w / h (HTML §15.4.3).
// A picture source that is selected and has width or height attributes is the img's dimension source (measured in
// Chromium, Firefox and WebKit: its attributes replace the img's own).
const CODE = 'E_LAYOUT_IMAGE_SIZE_UNDECLARED';
const page = inner => `<html lang="en"><body><main class="m">${inner}</main></body></html>`;
const base = '*{margin:0;box-sizing:border-box}html,body,.m{display:grid;grid-template-columns:minmax(0,1fr)}img,video{display:block}';
const run = (inner, css = '', extra = {}) => analyzeHTML(page(inner), {name: 'P', css: base + css, viewport: {min: 320, max: 1200, height: {min: 600, max: 900}}, ...extra});
const undeclared = r => r.diagnostics.filter(d => d.code === CODE);
const flagged = (inner, css, extra) => undeclared(run(inner, css, extra)).length > 0;

test('an img with no size declared is an error, with the fix in the message; the layout below it stays Unknown', () => {
  const r = run('<img src="/a.jpg" alt="">');
  const [d, ...rest] = undeclared(r);
  assert.ok(d, JSON.stringify(r.diagnostics.map(d => d.code)));
  assert.equal(rest.length, 0);
  assert.equal(d.severity, 'error');
  assert.equal(d.box, 'img@P/0/0/0');
  assert.match(d.message, /width and height attributes/);
  assert.match(d.message, /aspect-ratio/);
  assert.deepEqual(d.missing, ['width', 'height']);
  // The missing declaration is a decided violation; its height is still not known, so the layout after it is Unknown.
  assert.ok(r.diagnostics.some(d => d.code === 'U_LAYOUT_IMAGE'), JSON.stringify(r.diagnostics.map(d => d.code)));
  assert.equal(r.status, 'violated');
  assert.equal(r.ok, false);
});

test('both width and height declared: by attributes, by CSS (any definite length), or by the inline style attribute', () => {
  assert.equal(flagged('<img src="/a.jpg" alt="" width="400" height="300">'), false);
  assert.equal(flagged('<img src="/a.jpg" alt="" style="width:300px;height:200px">'), false);
  for (const css of ['img{width:300px;height:200px}', 'img{width:50%;height:20vh}', 'img{width:20rem;height:10em}', 'img{width:calc(100% - 2rem);height:calc(10vw + 20px)}', 'img{inline-size:300px;block-size:200px}', 'img{width:0;height:0}'])
    assert.equal(flagged('<img src="/a.jpg" alt="">', css), false, css);
  // A width attribute and a CSS height.
  assert.equal(flagged('<img src="/a.jpg" alt="" width="400">', 'img{height:120px}'), false);
});

test('one axis with an aspect-ratio: a CSS ratio, auto w / h, or the ratio both attributes give', () => {
  for (const css of ['img{width:100%;aspect-ratio:16/9}', 'img{width:20rem;aspect-ratio:auto 4/3}', 'img{height:200px;aspect-ratio:1}', 'img{width:calc(100% - 2rem);aspect-ratio:3/2}'])
    assert.equal(flagged('<img src="/a.jpg" alt="">', css), false, css);
  // The responsive reset: CSS overrides the attributes' height, and the attributes' ratio sizes it.
  assert.equal(flagged('<img src="/a.jpg" alt="" width="400" height="300">', 'img{max-width:100%;width:100%;height:auto}'), false);
  // Two attributes, both overridden: the ratio still holds.
  assert.equal(flagged('<img src="/a.jpg" alt="" width="400" height="300">', 'img{width:100%;height:auto}'), false);
});

test('not a declaration: one axis alone, auto, the content keywords, min/max sizes, srcset/sizes, contain-intrinsic-size, object-fit', () => {
  const one = (inner, css) => assert.equal(flagged(inner, css), true, `${inner} ${css}`);
  one('<img src="/a.jpg" alt="" width="400">');
  one('<img src="/a.jpg" alt="" height="300">');
  one('<img src="/a.jpg" alt="" style="width:100%">');
  one('<img src="/a.jpg" alt="">', 'img{width:100%;aspect-ratio:auto}');
  one('<img src="/a.jpg" alt="">', 'img{max-width:100%}');
  one('<img src="/a.jpg" alt="">', 'img{width:300px;min-height:100px;max-height:200px}');
  one('<img src="/a.jpg" alt="">', 'img{min-width:100px;min-height:100px}');
  for (const keyword of ['fit-content', 'min-content', 'max-content'])
    one('<img src="/a.jpg" alt="">', `img{width:${keyword};aspect-ratio:1}`);
  one('<img src="/a.jpg" alt="" srcset="/a.jpg 1x, /a2.jpg 2x" sizes="100vw">', 'img{width:100%}');
  one('<img src="/a.jpg" alt="">', 'img{width:100px;contain-intrinsic-size:100px 50px}');
  one('<img src="/a.jpg" alt="">', 'img{width:300px;object-fit:cover}');
  // An author aspect-ratio: auto overrides the ratio the attributes give (a presentational hint), as an author height: auto overrides the height attribute.
  one('<img src="/a.jpg" alt="" width="400" height="300">', 'img{width:100%;height:auto;aspect-ratio:auto}');
  // An author width: auto overrides the width attribute: only the height attribute and the ratio are left, which is enough.
  assert.equal(flagged('<img src="/a.jpg" alt="" width="400" height="300">', 'img{width:auto}'), false);
});

test('which axis is missing is reported', () => {
  assert.deepEqual(undeclared(run('<img src="/a.jpg" alt="" width="400">'))[0].missing, ['height']);
  assert.deepEqual(undeclared(run('<img src="/a.jpg" alt="">', 'img{height:100px}'))[0].missing, ['width']);
});

test('var(), !important and the cascade are read after substitution', () => {
  assert.equal(flagged('<img src="/a.jpg" alt="">', ':root{--w:320px;--h:200px}img{width:var(--w);height:var(--h)}'), false);
  assert.equal(flagged('<img src="/a.jpg" alt="">', ':root{--r:16/9}img{width:100%;aspect-ratio:var(--r)}'), false);
  assert.equal(flagged('<img src="/a.jpg" alt="">', 'img{width:var(--missing, auto);height:200px}'), true);
  // !important auto beats the inline height: undeclared height, no ratio.
  assert.equal(flagged('<img src="/a.jpg" alt="" style="height:200px">', 'img{width:300px;height:auto !important}'), true);
  assert.equal(flagged('<img src="/a.jpg" alt="" style="height:auto">', 'img{width:300px;height:200px !important}'), false);
});

test('an image that is not rendered is not checked: display: none, the hidden attribute, a closed details', () => {
  assert.equal(flagged('<img src="/a.jpg" alt="">', 'img{display:none}'), false);
  assert.equal(flagged('<img src="/a.jpg" alt="" hidden>', 'img{display:revert}'), false);
  // (An author display overrides the UA's [hidden] { display: none }: such an img is rendered, and checked.)
  assert.equal(flagged('<img src="/a.jpg" alt="" hidden>'), true);
  assert.equal(flagged('<div hidden><img src="/a.jpg" alt=""></div>'), false);
  assert.equal(flagged('<details><summary>More</summary><img src="/a.jpg" alt=""></details>'), false);
  // (Shown only in part of the range: reported there only.)
  const r = run('<img src="/a.jpg" alt="">', '@media (min-width: 600px){img{display:none}}');
  assert.equal(undeclared(r).length, 1);
  assert.equal(undeclared(r)[0].range.min, 320);
  assert.equal(undeclared(r)[0].range.max, 600);
  assert.equal(undeclared(r)[0].range.maxInclusive, false);
});

test('a declaration that varies over the viewport range: an error where it is missing, with that range', () => {
  const r = run('<img src="/a.jpg" alt="">', 'img{width:300px;height:200px}@media (min-width: 600px){img{height:auto}}');
  const found = undeclared(r);
  assert.equal(found.length, 1, JSON.stringify(found));
  assert.equal(found[0].range.min, 600);
  assert.equal(found[0].range.max, 1200);
  assert.deepEqual(found[0].missing, ['height']);
});

test('picture: a selected source with width/height attributes is the img\'s dimension source', () => {
  const css = 'img{width:100%;height:auto}';
  assert.equal(flagged('<picture><source srcset="/a.webp" type="image/webp" width="800" height="600"><img src="/a.jpg" alt=""></picture>', css), false);
  // A source without dimensions: the img's own attributes.
  assert.equal(flagged('<picture><source srcset="/a.webp" type="image/webp"><img src="/a.jpg" alt="" width="800" height="600"></picture>', css), false);
  assert.equal(flagged('<picture><source srcset="/a.webp" type="image/webp"><img src="/a.jpg" alt=""></picture>', css), true);
  // A source with only a width replaces both of the img's attributes (no ratio left).
  assert.equal(flagged('<picture><source srcset="/a.webp" type="image/webp" width="800"><img src="/a.jpg" alt="" width="800" height="600"></picture>', css), true);
  // By media: the wide source has no dimensions, so the error holds where it is selected.
  const r = run('<picture><source srcset="/wide.jpg" media="(min-width: 800px)"><source srcset="/narrow.jpg" width="400" height="400"><img src="/a.jpg" alt=""></picture>', css);
  const found = undeclared(r);
  assert.equal(found.length, 1, JSON.stringify(found));
  assert.equal(found[0].range.min, 800);
});

test('video: declared like an img (a poster does not size it)', () => {
  assert.equal(flagged('<video src="/a.mp4" poster="/p.jpg"></video>'), true);
  assert.equal(flagged('<video src="/a.mp4" poster="/p.jpg" width="640" height="360"></video>', 'video{width:100%;height:auto}'), false);
  assert.equal(flagged('<video src="/a.mp4"></video>', 'video{width:100%;aspect-ratio:16/9}'), false);
});

test('an inline svg is not this rule\'s (W_LAYOUT_SVG_UNSIZED)', () => {
  assert.equal(flagged('<svg viewBox="0 0 10 10"></svg>'), false);
});

test('absolutely positioned between insets: not a declaration (browsers disagree whether an img stretches between them)', () => {
  // Measured: Chromium stretches it between top: 0 and bottom: 0, Firefox and WebKit keep its natural size.
  assert.equal(flagged('<div class="c"><img src="/a.jpg" alt=""></div>', '.c{position:relative;height:200px}img{position:absolute;top:0;bottom:0;left:0;right:0}'), true);
  assert.equal(flagged('<div class="c"><img src="/a.jpg" alt=""></div>', '.c{position:relative;height:200px}img{position:absolute;inset:0;width:100%;height:100%}'), false);
});

test('a percentage height counts only where it resolves before the file loads: a containing block of definite height', () => {
  const pct = 'img{width:100px;height:100%}';
  // Measured in Chromium, Firefox and WebKit (the file held back until after the first layout): stable.
  for (const [inner, css] of [
    ['<div class="c"><img src="/a.jpg" alt=""></div>', '.m{display:block}.c{display:block;height:200px}'],
    ['<div class="c"><img src="/a.jpg" alt=""></div>', '.c{display:grid;grid-template-rows:200px}'],
    ['<div class="g"><div class="c"><img src="/a.jpg" alt=""></div></div>', '.g{display:grid;grid-template-rows:200px}'],
    ['<div class="f"><div class="c"><img src="/a.jpg" alt=""></div></div>', '.f{display:flex;height:200px}'],
    ['<div class="f"><img src="/a.jpg" alt=""></div>', '.f{display:flex;height:200px}'],
    ['<div class="w"><div class="c"><img src="/a.jpg" alt=""></div></div>', '.m{display:block}.w{height:400px}.c{height:50%}'],
    ['<div class="c"><img src="/a.jpg" alt=""></div>', '.c{position:fixed;top:0;bottom:0;left:0;width:300px}'],
    ['<div class="c"><img src="/a.jpg" alt=""></div>', '.m{display:block}.c{position:relative}img{position:absolute}'],
  ]) assert.equal(flagged(inner, css + pct), false, css);
  // Measured: the height follows the file (0 before it loads), so the percentage is not a declaration.
  for (const [inner, css] of [
    ['<div class="c"><img src="/a.jpg" alt=""></div>', '.m{display:block}.c{display:block}'],
    // a stretched grid item in an auto row
    ['<div class="c"><img src="/a.jpg" alt=""></div>', '.c{display:block}'],
    // the img a grid item of auto rows, or of 1fr rows in an auto-height grid
    ['<div class="c"><img src="/a.jpg" alt=""></div>', '.c{display:grid}'],
    ['<div class="c"><img src="/a.jpg" alt=""></div>', '.c{display:grid;grid-template-rows:1fr}'],
    ['<div class="f"><div class="c"><img src="/a.jpg" alt=""></div></div>', '.f{display:flex}.c{display:block}'],
    ['<div class="f"><div class="c"><img src="/a.jpg" alt=""></div></div>', '.f{display:flex;flex-direction:column}.c{display:block}'],
    ['<div class="w"><div class="c"><img src="/a.jpg" alt=""></div></div>', '.m{display:block}.w{display:block}.c{display:block;height:50%}'],
    ['<div class="c"><img src="/a.jpg" alt=""></div>', '.m{display:block}.c{display:block;height:fit-content}'],
    // html, body and main 100% tall, the img a grid item of main's auto row
    ['<img src="/a.jpg" alt="">', 'html,body,.m{height:100%}'],
  ]) assert.equal(flagged(inner, css + pct), true, css);
  // Both axes 100% in a box of fixed size: declared.
  assert.equal(flagged('<div class="c"><img src="/a.jpg" alt=""></div>', '.m{display:block}.c{display:block;width:300px;height:200px}img{width:100%;height:100%}'), false);
});

test('a percentage width counts only where its containing block\'s width does not follow its content', () => {
  const pct = 'img{width:100%;aspect-ratio:16/9}';
  // Measured in Chromium, Firefox and WebKit: stable.
  for (const [inner, css] of [
    ['<div class="c"><img src="/a.jpg" alt=""></div>', '.c{display:grid}'],
    ['<div class="c"><img src="/a.jpg" alt=""></div>', '.c{display:grid;grid-template-columns:1fr}'],
    ['<div class="c"><img src="/a.jpg" alt=""><div></div><div></div></div>', '.c{display:grid;grid-template-columns:repeat(3,1fr)}'],
    ['<div class="c"><img src="/a.jpg" alt=""></div>', '.c{display:grid;grid-template-columns:minmax(0,1fr);justify-items:start}'],
    ['<div class="f"><div class="c"><img src="/a.jpg" alt=""></div></div>', '.f{display:flex}.c{flex:1}'],
    ['<div class="f"><img src="/a.jpg" alt=""></div>', '.f{display:flex}'],
    ['<div class="f"><div class="c"><img src="/a.jpg" alt=""></div></div>', '.f{display:flex;flex-direction:column}'],
    ['<div class="r"><div class="c"><img src="/a.jpg" alt=""></div></div>', '.r{position:relative;width:500px;height:300px}.c{position:absolute;left:0;right:0}'],
    ['<div class="c"><div><img src="/a.jpg" alt=""></div></div>', '.m{display:block}'],
  ]) assert.equal(flagged(inner, css + pct), false, css);
  // Measured: 0×0 before the file loads, 800×450 after (a shrink-to-fit containing block).
  for (const [inner, css] of [
    ['<div class="c"><img src="/a.jpg" alt=""></div>', '.m{display:block}.c{display:inline-block}'],
    ['<div class="c"><img src="/a.jpg" alt=""></div>', '.m{display:block}.c{float:left}'],
    ['<div class="c"><img src="/a.jpg" alt=""></div>', '.c{display:grid;grid-template-columns:auto;justify-content:start}'],
    ['<div class="c"><div><img src="/a.jpg" alt=""></div></div>', '.c{display:flex}'],
    ['<div class="f"><div class="c"><img src="/a.jpg" alt=""></div></div>', '.f{display:flex;flex-direction:column;align-items:flex-start}'],
    ['<div class="r"><div class="c"><img src="/a.jpg" alt=""></div></div>', '.r{position:relative;width:500px;height:300px}.c{position:absolute;left:0}'],
  ]) assert.equal(flagged(inner, css + pct), true, css);
  // Measured stable: a flex item with a definite flex-basis (whatever its flex-grow: a percentage-wide img adds nothing
  // to its min-content width), and a cell of a fixed-layout table of definite width.
  const text = '<div class="t">Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua</div>';
  for (const css of ['.c{flex:0 0 200px}', '.c{flex-basis:200px}', '.c{flex:0 1 30%}', '.c{flex-basis:50%}', '.c{flex:0 0 40%}'])
    assert.equal(flagged(`<div class="f"><div class="c"><img src="/a.jpg" alt=""></div>${text}</div>`, '.m{display:block}.f{display:flex}' + css + pct), false, css);
  assert.equal(flagged(`<table class="tb"><tr><td><img src="/a.jpg" alt=""></td><td>long text cell content here</td></tr></table>`, '.m{display:block}.tb{width:100%;table-layout:fixed}' + pct), false, 'table-layout: fixed');
  // Measured shifting: flex-basis: content (the content's width, as flex: auto).
  for (const css of ['.c{flex-basis:content}', '.c{flex:1 1 content}'])
    assert.equal(flagged(`<div class="f"><div class="c"><img src="/a.jpg" alt=""></div>${text}</div>`, '.m{display:block}.f{display:flex}' + css + pct), true, css);
  // Measured shifting: flex: auto beside text (its basis is its content), an auto-layout table, a button.
  assert.equal(flagged(`<div class="f"><div class="c"><img src="/a.jpg" alt=""></div>${text.replace('class="t"', 'class="c"')}</div>`, '.m{display:block}.f{display:flex}.c{flex:auto}' + pct), true, 'flex: auto');
  assert.equal(flagged(`<table class="tb"><tr><td><img src="/a.jpg" alt=""></td><td>text</td></tr></table>`, '.m{display:block}.tb{width:100%}' + pct), true, 'table-layout: auto');
  assert.equal(flagged('<button type="button"><img src="/a.jpg" alt=""></button>', '.m{display:block}' + pct), true, 'button');
  // The attributes' pair with width: 100%; height: auto inside an inline-block: the width is cyclic too.
  assert.equal(flagged('<div class="c"><img src="/a.jpg" alt="" width="400" height="300"></div>', '.m{display:block}.c{display:inline-block}img{width:100%;height:auto}'), true);
});

test('dimension attributes are read by HTML\'s rules for dimension values: an invalid one is no size hint', () => {
  for (const attrs of ['width="auto" height="auto"', 'width="" height=""', 'width="abc" height="abc"', 'width=" x1" height="-5"'])
    assert.equal(flagged(`<img src="/a.jpg" alt="" ${attrs}>`), true, attrs);
  // Measured in Chromium, Firefox and WebKit: these reserve their box.
  for (const attrs of ['width="400px" height="300px"', 'width="40%" height="300"', 'width="400.5" height="300.5"', 'width=" 400" height="300abc"'])
    assert.equal(flagged(`<img src="/a.jpg" alt="" ${attrs}>`), false, attrs);
  // An invalid pair gives no ratio either.
  assert.equal(flagged('<img src="/a.jpg" alt="" width="auto" height="auto">', 'img{width:100%;height:auto}'), true);
  // The reviewer's case: invalid attributes in a fixed box with a known file were verified.
  const r = run('<div class="v"><img src="/a.jpg" alt="" width="auto" height="auto"></div>', '.v{display:block;overflow:hidden;width:300px;height:170px}', {images: {'/a.jpg': {width: 200, height: 100}}});
  assert.equal(r.status, 'violated', JSON.stringify(r.diagnostics.map(d => d.code)));
  // A valid px attribute is laid out as the browsers do (300px wide).
  const laid = run('<img src="/a.jpg" alt="" width="300px" height="200px">', '', {images: {'/a.jpg': {width: 300, height: 200}}});
  assert.equal(laid.status, 'verified', JSON.stringify(laid.diagnostics));
  assert.equal(laid.sizes.find(s => s.box.startsWith('img')).inlineSize.constant, '300');
});

test('fallback content of a video, audio or object is not rendered; a canvas fallback is (Firefox draws it)', () => {
  // Measured: no box in Chromium, Firefox and WebKit for the video and object fallback; Firefox draws a canvas's.
  assert.equal(flagged('<video width="640" height="360"><img src="/a.jpg" alt=""></video>'), false);
  assert.equal(flagged('<audio controls><img src="/a.jpg" alt=""></audio>'), false);
  assert.equal(flagged('<object data="/x.svg" type="image/svg+xml" width="64" height="36"><img src="/a.jpg" alt=""></object>'), false);
  assert.equal(flagged('<canvas width="64" height="36"><img src="/a.jpg" alt=""></canvas>', 'canvas{display:block}'), true);
});

test('a picture source of a type the browsers do not all decode does not give the img its size', () => {
  // Measured: every browser skips an image/x-bogus source, Firefox an image/jxl one; the img's own declaration holds.
  for (const type of ['image/x-bogus', 'image/jxl']) {
    const r = run(`<picture><source srcset="/a.jxl" type="${type}" width="800" height="600"><img src="/a.jpg" alt=""></picture>`, 'img{width:100%;height:auto}');
    assert.equal(r.status, 'violated', type);
    assert.equal(undeclared(r).length, 1, type);
    // The img declaring its own size is not undeclared (the layout where the source is selected stays Unknown).
    assert.equal(flagged(`<picture><source srcset="/a.jxl" type="${type}" width="800" height="600"><img src="/a.jpg" alt="" width="800" height="600"></picture>`, 'img{width:100%;height:auto}'), false, type);
  }
});

test('a percentage height in a box sized by its aspect-ratio and a definite width resolves (measured stable)', () => {
  const cover = 'img{width:100%;height:100%;object-fit:cover}';
  assert.equal(flagged('<div class="th"><img src="/a.jpg" alt=""></div>', '.m{display:block}.th{width:200px;aspect-ratio:1}' + cover), false);
  assert.equal(flagged('<div class="th"><img src="/a.jpg" alt=""></div>', '.m{display:block}.th{width:200px;aspect-ratio:1;overflow:hidden}' + cover), false);
  assert.equal(flagged('<div class="g"><a class="c" href="#"><img src="/a.jpg" alt=""></a><a class="c" href="#"><img src="/b.jpg" alt=""></a></div>', '.m{display:block}.g{display:grid;grid-template-columns:repeat(2,1fr)}.c{display:block;aspect-ratio:1}' + cover), false);
  // Measured shifting: a min-height is not a height; a box with a ratio but a content-sized width.
  assert.equal(flagged('<div class="h"><img src="/a.jpg" alt=""></div>', '.m{display:block}.h{min-height:60vh}' + cover), true);
  assert.equal(flagged('<div class="th"><img src="/a.jpg" alt=""></div>', '.m{display:block}.th{display:inline-block;aspect-ratio:1}' + cover), true);
});

test('a binding is marked by the adapters with data-veriss-dynamic; the literal value "dynamic" is an invalid attribute', () => {
  // Measured: width="dynamic" is no size hint in any browser.
  assert.equal(flagged('<img src="/a.jpg" alt="" width="dynamic" height="dynamic">'), true);
  const r = run('<img src="/a.jpg" alt="" width="dynamic" height="dynamic" data-veriss-dynamic="width height">');
  assert.equal(undeclared(r).length, 0);
  assert.ok(r.diagnostics.some(d => d.code === 'U_LAYOUT_IMAGE' && d.declaration), JSON.stringify(r.diagnostics.map(d => d.code)));
  const s = run('<img src="/a.jpg" alt="" data-veriss-dynamic="style">');
  assert.equal(undeclared(s).length, 0);
  assert.ok(s.diagnostics.some(d => d.declaration));
});

test('a content-keyword min or max size on the image is its natural size (0 before the file loads): that axis is not declared', () => {
  // Measured shifting in Chromium, Firefox and WebKit.
  for (const css of ['img{width:100%;aspect-ratio:2/1;max-width:max-content}', 'img{width:100%;aspect-ratio:2/1;max-width:fit-content}', 'img{width:600px;aspect-ratio:2/1;max-width:min-content}', 'img{width:100%;aspect-ratio:2/1;min-width:max-content}', 'img{height:300px;aspect-ratio:2/1;max-height:max-content}'])
    assert.equal(flagged('<div><img src="/a.jpg" alt=""></div>', '.m{display:block}' + css), true, css);
  assert.equal(flagged('<div><img src="/a.jpg" alt="" width="1200" height="600"></div>', '.m{display:block}img{width:100%;height:auto;max-width:max-content}'), true);
  // A definite cap is fine.
  assert.equal(flagged('<div><img src="/a.jpg" alt=""></div>', '.m{display:block}img{width:100%;aspect-ratio:2/1;max-width:600px}'), false);
});

test('a bare data-veriss-dynamic marks width, height and style as bound', () => {
  for (const marker of ['data-veriss-dynamic', 'data-veriss-dynamic=""']) {
    const r = run(`<img src="/a.jpg" alt="" ${marker}>`);
    assert.equal(undeclared(r).length, 0, marker);
    assert.ok(r.diagnostics.some(d => d.declaration), marker);
  }
});

test('also declared: equal min- and max-heights', () => {
  // Measured stable in Chromium, Firefox and WebKit. (contain: size with a contain-intrinsic-size is stable too, but
  // contain: size is not modeled: the value is dropped, so such an image stays flagged.)
  assert.equal(flagged('<img src="/a.jpg" alt="">', 'img{width:100px;min-height:300px;max-height:300px}'), false);
  // (contain-intrinsic-size without contain: size is the file's size once it loads.)
  assert.equal(flagged('<img src="/a.jpg" alt="">', 'img{width:100px;contain-intrinsic-size:100px 50px}'), true);
  assert.equal(flagged('<img src="/a.jpg" alt="">', 'img{width:100px;min-height:300px;max-height:400px}'), true);
});

test('with the file\'s size known: an unreserved image that shifts is E_LAYOUT_IMAGE_UNRESERVED alone; one sealed in a fixed box is undeclared only', () => {
  const images = {'/a.jpg': {width: 1200, height: 600}};
  const shifting = run('<img src="/a.jpg" alt=""><p class="t"></p>', 'img{width:300px}.t{height:20px}', {images});
  const codes = shifting.diagnostics.map(d => d.code);
  assert.ok(codes.includes('E_LAYOUT_IMAGE_UNRESERVED'), JSON.stringify(codes));
  assert.ok(!codes.includes(CODE), JSON.stringify(codes));
  const sealed = run('<div class="v"><img src="/a.jpg" alt=""></div>', '.v{display:block;overflow:hidden;width:300px;height:170px}', {images});
  assert.deepEqual(sealed.diagnostics.filter(d => d.code.startsWith('E_LAYOUT_IMAGE')).map(d => d.code), [CODE]);
  assert.equal(sealed.status, 'violated');
});

test('an undeclared image beside something else Unknown: the page is violated, and the Unknown is kept', () => {
  const r = run('<img src="/a.jpg" alt=""><div class="x"></div>', '.x{display:-webkit-box}');
  assert.equal(r.status, 'violated');
  assert.ok(r.diagnostics.some(d => d.severity === 'unknown'));
  assert.ok(undeclared(r).length);
});

test('percentage heights inside a definite column flex distinguish a fixed basis from the automatic minimum', () => {
  const html = '<div class="f"><div class="item"><img src="/a.jpg" alt=""></div></div>';
  const css = '.f{display:flex;flex-direction:column;height:200px}.item{flex:1}img{width:100px;height:100%}';
  const known = run(html, css + '.item{min-height:0}');
  assert.equal(undeclared(known).length, 0);
  assert.equal(known.diagnostics.some(d => d.declaration), false);
  const uncertain = run(html, css);
  assert.equal(undeclared(uncertain).length, 0);
  assert.ok(uncertain.diagnostics.some(d => d.code === 'U_LAYOUT_IMAGE' && d.declaration && /percentage/.test(d.message)));
  assert.equal(flagged(html, css + '.f{height:auto}'), true);
});

test('a fixed table with a percentage width in a shrink-to-fit wrapper has an undecided image declaration', () => {
  const html = '<div class="wrapper"><table><tr><td><img src="/a.jpg" alt=""></td></tr></table></div>';
  const css = '.wrapper{display:inline-block}table{table-layout:fixed;width:100%}img{width:100%;aspect-ratio:2/1}';
  const uncertain = run(html, css);
  assert.equal(undeclared(uncertain).length, 0);
  assert.ok(uncertain.diagnostics.some(d => d.code === 'U_LAYOUT_IMAGE' && d.declaration && /percentage/.test(d.message)));
  assert.equal(flagged(html, css + 'table{table-layout:auto}'), true);
  const fixed = run(html, css + 'table{width:240px}');
  assert.equal(undeclared(fixed).length, 0);
  assert.equal(fixed.diagnostics.some(d => d.declaration), false);
});
