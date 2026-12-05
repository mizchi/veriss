import test from 'node:test';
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

test('a percentage height counts where its containing block has a definite height; against an auto height it behaves as auto', () => {
  assert.equal(flagged('<div class="c"><img src="/a.jpg" alt=""></div>', '.c{display:block;width:300px;height:200px}img{width:100%;height:100%}'), false);
  // Measured: height: 100% in an auto-height block is auto (Chromium, Firefox and WebKit).
  assert.equal(flagged('<div class="c"><img src="/a.jpg" alt=""></div>', '.m{display:block}.c{display:block}img{width:100%;height:100%}'), true);
  // (A stretched grid item's height is definite for its content's percentages.)
  assert.equal(flagged('<div class="c"><img src="/a.jpg" alt=""></div>', '.c{display:block}img{width:100%;height:100%}'), false);
  // (A grid area is definite: a grid item's percentage height resolves against it.)
  assert.equal(flagged('<div class="c"><img src="/a.jpg" alt=""></div>', '.c{display:grid;grid-template-rows:200px}img{width:100%;height:100%}'), false);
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
