import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// A banner: a block whose only content is a link (an inline box: a or span, no text, no edges, the block's font)
// around one image. The link adds nothing to the line: its strut is the block's, so the image sits on the block's line
// as if it were the block's own child (inline-replaced-line.test.mjs), and the link is as wide as the image and as tall
// as the line. Measured in Chromium, Firefox and WebKit (e2e/layout-inline-link-image.spec.mjs).
const vp = {min: 320, max: 800, height: {min: 600, max: 900}};
const roboto = (lineHeight, extra = {}) => ({family: 'Roboto', size: 16, lineHeight, weight: 400, ascent: 15, descent: 4, ...extra});
const run = (slot, {css = '', boxes = {}, ua, img = 'src="ad.png"', inner, images = {'ad.png': {width: 300, height: 250}}} = {}) => analyzeHTML(`<html lang="en"><body><main><div class="slot">${inner ?? `<a href="/lp"><img ${img} alt="ad"></a>`}</div><p class="after">x</p></main></body></html>`, {
  name: 'P', viewport: vp, ua, images, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}],
  boxes: {'.after': {minInlineSize: 10, maxInlineSize: 10, intrinsicBlockSize: 20}, ...boxes},
  css: `body,p{margin:0}.slot{${slot}}${css}`,
});
const value = (a, vw) => Number(String(a.coefficient).split('/').reduce((p, c) => p / c)) * vw + Number(String(a.constant).split('/').reduce((p, c) => p / c));
const rect = (report, label, vw = 400) => {
  const s = report.sizes.find(s => (s.box === label || s.box.startsWith(label + '@')) && s.rect && s.range.min <= vw && vw <= s.range.max);
  assert.ok(s, `${label}: ${JSON.stringify(report.diagnostics.filter(d => d.severity !== 'info').map(d => `${d.code}: ${d.message}`))}`);
  return ['inlineStart', 'blockStart', 'inlineSize', 'blockSize'].map(k => Math.round(value(s.rect[k], vw) * 1e6) / 1e6);
};
// (Under a clipping ancestor a box has no rect, only its size.)
const size = (report, label, vw = 400) => {
  const s = report.sizes.find(s => (s.box === label || s.box.startsWith(label + '@')) && s.range.min <= vw && vw <= s.range.max);
  assert.ok(s?.blockSize, label);
  return ['inlineSize', 'blockSize'].map(k => Math.round(value(s[k], vw) * 1e6) / 1e6);
};
const unknowns = report => report.diagnostics.filter(d => d.severity === 'unknown').map(d => `${d.code}: ${d.message}`);
const errors = report => report.diagnostics.filter(d => d.severity === 'error').map(d => d.code);

test('font-size: 0 on the block: the line is the image, the link is the image\'s box', () => {
  for (const tag of ['a', 'span']) {
    const report = run('font-size:0', {inner: `<${tag}${tag === 'a' ? ' href="/lp"' : ''}><img src="ad.png" alt="ad"></${tag}>`});
    assert.deepEqual(unknowns(report), [], tag);
    assert.deepEqual(rect(report, 'img'), [0, 0, 300, 250]);
    assert.deepEqual(rect(report, tag), [0, 0, 300, 250]);
    assert.deepEqual(rect(report, '.slot'), [0, 0, 400, 250]);
    assert.deepEqual(rect(report, '.after')[1], 250);
  }
});

test('on the baseline with the block font\'s ascent and descent: the descent gap under the image (Chromium)', () => {
  for (const [lh, expected] of [[20, 255], [30, 260], [16, 253]]) {
    const report = run(`font-family:Roboto;font-size:16px;line-height:${lh}px`, {boxes: {'.slot': {font: roboto(lh)}}});
    assert.deepEqual(unknowns(report), [], String(lh));
    assert.deepEqual(rect(report, 'img'), [0, 0, 300, 250]);
    assert.deepEqual(rect(report, 'a'), [0, 0, 300, expected]);
    assert.equal(rect(report, '.slot')[3], expected);
  }
  // An image shorter than the strut's ascent sits lower: 12px in a 20px line at y = 3.
  const short = run('font-family:Roboto;font-size:16px;line-height:20px', {boxes: {'.slot': {font: roboto(20)}}, images: {'ad.png': {width: 40, height: 12}}});
  assert.deepEqual(unknowns(short), []);
  assert.deepEqual(rect(short, 'img'), [0, 3, 40, 12]);
  assert.equal(rect(short, '.slot')[3], 20);
});

test('the image\'s auto height from its file and a % width: placed on the line, sized against the block', () => {
  // width: 100% of the block (the link is not its containing block), height from the file's ratio (320×1200).
  const report = run('font-family:Roboto;font-size:16px;line-height:20px;width:160px', {css: 'img{width:100%;height:auto}', boxes: {'.slot': {font: roboto(20)}}, images: {'ad.png': {width: 320, height: 1200}}});
  assert.deepEqual(unknowns(report), []);
  assert.deepEqual(rect(report, 'img'), [0, 0, 160, 600]);
  assert.deepEqual(rect(report, 'a'), [0, 0, 160, 605]);
  // A % width of a block whose width follows the viewport: the height follows it too.
  const fluid = run('font-size:0', {css: 'img{width:50%;height:auto}', images: {'ad.png': {width: 320, height: 1200}}});
  assert.deepEqual(unknowns(fluid), []);
  assert.deepEqual(rect(fluid, 'img', 400), [0, 0, 200, 750]);
  assert.deepEqual(rect(fluid, 'a', 600), [0, 0, 300, 1125]);
  // max-width: 100% caps the file's width at the block's.
  const capped = run('font-size:0;width:160px', {css: 'img{max-width:100%;height:auto}', images: {'ad.png': {width: 320, height: 1200}}});
  assert.deepEqual(unknowns(capped), []);
  assert.deepEqual(rect(capped, 'img'), [0, 0, 160, 600]);
  // A % height against the block's px height.
  const tall = run('font-size:0;width:300px;height:170px;overflow:hidden', {css: 'img{width:100%;height:100%}', images: {'ad.png': {width: 640, height: 360}}});
  assert.deepEqual(unknowns(tall), []);
  assert.deepEqual(size(tall, 'img'), [300, 170]);
});

test('a banner image wider than its fixed, clipping box is reported', () => {
  const report = run('font-size:0;width:160px;height:600px;overflow:hidden', {images: {'ad.png': {width: 320, height: 1200}}});
  assert.deepEqual(unknowns(report), []);
  assert.equal(report.status, 'violated');
  assert.ok(errors(report).includes('E_LAYOUT_ITEM_SIZE'), JSON.stringify(errors(report)));
  // Fitted (width: 100%; height: auto): nothing to report.
  const fitted = run('font-size:0;width:160px;height:600px;overflow:hidden', {img: 'src="ad.png" width="320" height="1200"', css: '.slot img{width:100%;height:auto}', images: {'ad.png': {width: 320, height: 1200}}});
  assert.deepEqual(unknowns(fitted), []);
  assert.deepEqual(errors(fitted), []);
  assert.deepEqual(size(fitted, 'img'), [160, 600]);
});

test('vertical-align: top or bottom with a px line no taller than the image; text-align centres the link', () => {
  for (const va of ['top', 'bottom']) {
    const report = run('font-size:16px;line-height:24px', {css: `img{vertical-align:${va}}`});
    assert.deepEqual(unknowns(report), [], va);
    assert.equal(rect(report, '.slot')[3], 250);
  }
  const centred = run('font-size:0;text-align:center');
  assert.deepEqual(unknowns(centred), []);
  assert.deepEqual(rect(centred, 'img', 400), [50, 0, 300, 250]);
  assert.deepEqual(rect(centred, 'a', 400), [50, 0, 300, 250]);
  // Whitespace around the image inside the link, and around the link, collapses away.
  const spaced = run('font-size:0', {inner: '\n  <a href="/lp">\n    <img src="ad.png" alt="ad">\n  </a>\n'});
  assert.deepEqual(unknowns(spaced), []);
  assert.deepEqual(rect(spaced, 'img'), [0, 0, 300, 250]);
});

test('outside the subset the line stays Unknown, and says why', () => {
  const inline = m => m.startsWith('U_LAYOUT_INLINE');
  // On the baseline with no font metrics: the descent under the image is not known (the image's own reason).
  const plain = run('font-size:16px');
  assert.ok(unknowns(plain).some(m => inline(m) && /descent/.test(m)), JSON.stringify(unknowns(plain)));
  const cases = {
    'padding on the link': ['font-size:0', {css: 'a{padding:0 4px}'}],
    'a margin on the link': ['font-size:0', {css: 'a{margin-left:4px}'}],
    'a border on the link': ['font-size:0', {css: 'a{border:1px solid}'}],
    'another font size on the link': ['font-size:0', {css: 'a{font-size:16px}'}],
    'another line-height on the link': ['font-family:Roboto;font-size:16px;line-height:20px', {css: 'a{line-height:40px}', boxes: {'.slot': {font: roboto(20)}}}],
    'vertical-align on the link': ['font-size:0', {css: 'a{vertical-align:middle}'}],
    'a relative link': ['font-size:0', {css: 'a{position:relative;top:4px}'}],
    'text beside the image': ['font-size:0', {inner: '<a href="/lp">Ad <img src="ad.png" alt="ad"></a>'}],
    'two images': ['font-size:0', {inner: '<a href="/lp"><img src="ad.png" alt="ad"><img src="ad.png" alt="ad"></a>'}],
    'a link around a box': ['font-size:0', {inner: '<a href="/lp"><span><img src="ad.png" alt="ad"></span></a>'}],
  };
  for (const [name, [slot, opts]] of Object.entries(cases)) {
    const report = run(slot, opts);
    // (Its imgs declare no size, so the page is also violated: E_LAYOUT_IMAGE_SIZE_UNDECLARED.)
    assert.ok(unknowns(report).length, name);
    assert.ok(unknowns(report).some(inline), `${name}: ${JSON.stringify(unknowns(report))}`);
  }
  // Generated content in the link is another inline box on the line: Unknown (as generated text is).
  assert.ok(unknowns(run('font-size:0', {css: 'a::after{content:"x"}'})).length);
  assert.ok(unknowns(run('font-size:0', {css: 'a::before{content:"";position:absolute}'})).length);
});

test('an image that is the block\'s own child: an auto height from its file, a % height of the block\'s px height', () => {
  // (inline-replaced-line.test.mjs took only px heights.)
  const auto = run('font-family:Roboto;font-size:16px;line-height:20px', {inner: '<img src="ad.png" alt="ad">', boxes: {'.slot': {font: roboto(20)}}});
  assert.deepEqual(unknowns(auto), []);
  assert.deepEqual(rect(auto, 'img'), [0, 0, 300, 250]);
  assert.equal(rect(auto, '.slot')[3], 255);
  const short = run('font-family:Roboto;font-size:16px;line-height:20px', {inner: '<img src="ad.png" alt="ad">', boxes: {'.slot': {font: roboto(20)}}, images: {'ad.png': {width: 40, height: 12}}});
  assert.deepEqual(rect(short, 'img'), [0, 3, 40, 12]);
  // A poster filling a 300×170 clipping box: the line under it is clipped, the box keeps its height.
  const poster = run('font-family:Roboto;font-size:16px;line-height:20px;width:300px;height:170px;overflow:hidden', {inner: '<img src="ad.png" alt="">', css: 'img{width:100%;height:100%}', boxes: {'.slot': {font: roboto(20)}}, images: {'ad.png': {width: 640, height: 360}}});
  // The line is 5px taller than the box: the descent under the image reaches past its 170px (clipped, and reported as
  // content the box does not fit, with the baseline-gap warning that says why).
  assert.deepEqual(unknowns(poster), []);
  assert.deepEqual(size(poster, 'img'), [300, 170]);
  assert.ok(poster.diagnostics.some(d => d.code === 'E_LAYOUT_TRACKS' && /175px but receives 170px/.test(d.message)), JSON.stringify(errors(poster)));
  assert.ok(poster.layoutWarnings.some(w => w.code === 'W_LAYOUT_IMAGE_BASELINE_GAP'));
  // A % width of a fluid block: the least height over the viewport range decides (here 50% of 320px: 600px tall).
  const fluid = run('font-family:Roboto;font-size:16px;line-height:20px', {inner: '<img src="ad.png" alt="ad">', css: 'img{width:50%;height:auto}', boxes: {'.slot': {font: roboto(20)}}, images: {'ad.png': {width: 320, height: 1200}}});
  assert.deepEqual(unknowns(fluid), []);
  assert.deepEqual(rect(fluid, 'img', 400), [0, 0, 200, 750]);
  assert.equal(rect(fluid, '.slot', 400)[3], 755);
});
