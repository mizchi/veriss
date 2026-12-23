// An image alone on its line (optionally in a link with no text and no edges), on the baseline: the line box keeps the
// strut's descent under the image, so a box exactly as tall as the image is a few px short of its line. What overflows
// is empty line space, no ink, and it is judged by its consequence (as an absolute box's overhang is,
// absolute-overhang.test.mjs):
//   - the box hides it (overflow-y hidden / clip): nothing is lost, no error;
//   - it is visible: nothing is painted there, no error on the box; it still grows the scrollable overflow of the
//     scroll container around the box (or the page): an error where that makes one that fits scroll;
//   - the box scrolls (auto / scroll): the strut makes a box whose content fits scroll, an error (E_LAYOUT_TRACKS);
//   - auto height: the box grows, no overflow.
// W_LAYOUT_IMAGE_BASELINE_GAP names the gap in every case. A line that may paint in the descent (a background, a
// box-shadow or an outline on the link, a list marker) keeps the error. Measured in Chromium, Firefox and WebKit
// (e2e/layout-strut-overflow.spec.mjs).
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const roboto = {family: 'Roboto', size: 16, lineHeight: 20, weight: 400, ascent: 15, descent: 4};
const linked = '<a href="/lp"><img src="ad.png" alt="ad"></a>', bare = '<img src="ad.png" alt="ad">';
// .slot: 300×250, its line 255px (the Roboto strut at 16px/20px: 15px above the baseline, 5px below).
const run = (slot, {inner = linked, css = '', before = '', after = '<p class="after">x</p>', scrollIntent, viewport = {min: 320, max: 800, height: {min: 600, max: 900}}, image = {width: 300, height: 250}} = {}) =>
  analyzeHTML(`<html lang="en"><body><main>${before}<div class="slot">${inner}</div>${after}</main></body></html>`, {
    name: 'P', viewport, images: {'ad.png': image}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}], ...(scrollIntent ? {scrollIntent} : {}),
    boxes: {...(after.includes('after') ? {'.after': {minInlineSize: 10, maxInlineSize: 10, intrinsicBlockSize: 20}} : {}), '.slot': {font: roboto}},
    css: `body,p{margin:0}.slot{font-family:Roboto;font-size:16px;line-height:20px;width:300px;height:250px;${slot}}img{width:300px;height:250px}${css}`,
  });
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => `${d.code}: ${d.message}`);
const errors = r => r.diagnostics.filter(d => d.severity === 'error');
const tracks = r => errors(r).filter(d => d.code === 'E_LAYOUT_TRACKS');
const gap = r => (r.layoutWarnings ?? []).some(w => w.code === 'W_LAYOUT_IMAGE_BASELINE_GAP');
const say = r => JSON.stringify([...unknowns(r), ...errors(r).map(d => `${d.code}: ${d.message}`)]);

test('overflow hidden or clip: only the empty descent is cut off, no error; the gap warning stays', () => {
  for (const inner of [linked, bare]) for (const overflow of ['hidden', 'clip']) {
    const r = run(`overflow:${overflow}`, {inner});
    assert.deepEqual(unknowns(r), [], `${overflow} ${inner}`);
    assert.deepEqual(tracks(r), [], `${overflow} ${inner}: ${say(r)}`);
    assert.ok(gap(r), `${overflow} ${inner}: W_LAYOUT_IMAGE_BASELINE_GAP`);
  }
});

test('overflow visible with content after it: the empty descent paints nothing and adds no scrolling', () => {
  for (const inner of [linked, bare]) {
    const r = run('', {inner});
    assert.deepEqual(unknowns(r), [], inner);
    assert.deepEqual(tracks(r), [], `${inner}: ${say(r)}`);
    assert.ok(gap(r), inner);
  }
});

// The slot in a 250px scroll container (overflow-y auto, scrolling by its CSS) or one that hides its overflow, with content
// after it or not.
const inScroller = (overflow, after) => analyzeHTML(`<html lang="en"><body><div class="scroller"><div class="slot">${linked}</div>${after}</div><p class="after">x</p></body></html>`, {
  name: 'P', scrollIntent: 'css', viewport: {min: 320, max: 800, height: {min: 600, max: 900}}, images: {'ad.png': {width: 300, height: 250}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}],
  boxes: {'.after': {minInlineSize: 10, maxInlineSize: 10, intrinsicBlockSize: 20}, '.slot': {font: roboto}},
  css: `body,p{margin:0}.scroller{height:250px;overflow-y:${overflow}}.slot{font-family:Roboto;font-size:16px;line-height:20px;width:300px;height:250px}img{width:300px;height:250px}`,
});

test('overflow visible: the descent past the box makes a scroll container that fits scroll, an error; a longer one not', () => {
  const r = inScroller('auto', '');
  assert.deepEqual(unknowns(r), []);
  const e = tracks(r);
  assert.ok(e.length && e.every(d => d.box === '.slot' && d.container === '.scroller'), say(r));
  assert.match(e[0].message, /\.scroller/);
  // Content under the slot in the scroller reaches past the descent: no scrolling added.
  const longer = inScroller('auto', '<p class="after">x</p>');
  assert.deepEqual(unknowns(longer), []);
  assert.deepEqual(tracks(longer), [], say(longer));
  // A scroller that hides its overflow cuts the descent off instead: nothing.
  const hidden = inScroller('hidden', '');
  assert.deepEqual(unknowns(hidden), []);
  assert.deepEqual(tracks(hidden), [], say(hidden));
});

test('overflow visible at the bottom of a page that fits the viewport: the descent makes the page scroll, an error', () => {
  const page = height => run('', {before: '<div class="pad"></div>', after: '', css: '.pad{height:350px}', viewport: {min: 320, max: 800, height: {min: height, max: height}}});
  const r = page(600);
  assert.deepEqual(unknowns(r), []);
  const e = tracks(r);
  assert.ok(e.length && e.every(d => d.box === '.slot' && d.container === 'viewport'), say(r));
  // A taller viewport: the page fits with the descent, nothing.
  assert.deepEqual(tracks(page(700)), [], say(page(700)));
});

test('overflow auto or scroll: the descent makes a box whose content fits scroll, an error', () => {
  for (const scrollIntent of [undefined, 'css']) for (const overflow of ['auto', 'scroll']) for (const inner of [linked, bare]) {
    const r = run(`overflow-y:${overflow}`, {inner, scrollIntent});
    assert.deepEqual(unknowns(r), [], `${overflow} ${scrollIntent}`);
    const e = tracks(r);
    assert.ok(e.some(d => d.box === '.slot' && d.axis === 'block' && /255px but receives 250px/.test(d.message)), `${overflow} ${scrollIntent} ${inner}: ${say(r)}`);
  }
});

test('overflow auto with an image taller than the box: it scrolls for the image (waived by the CSS scroll intent), and the descent only adds 5px to that', () => {
  const r = run('overflow-y:auto', {scrollIntent: 'css', css: 'img{height:400px}', image: {width: 300, height: 400}});
  assert.deepEqual(unknowns(r), []);
  assert.deepEqual(tracks(r), [], say(r));
  assert.ok(gap(r));
  // Without the CSS scroll intent the image's own overflow is reported, as before.
  const strict = run('overflow-y:auto', {scrollIntent: 'contract', css: 'img{height:400px}', image: {width: 300, height: 400}});
  assert.ok(tracks(strict).some(d => /405px but receives 250px/.test(d.message)), say(strict));
});

test('the image itself taller than the box is still an error (ink is cut off)', () => {
  for (const overflow of ['hidden', 'visible']) {
    const r = run(`overflow:${overflow}`, {css: 'img{height:260px}', image: {width: 300, height: 260}});
    assert.deepEqual(unknowns(r), []);
    assert.ok(tracks(r).some(d => /265px but receives 250px/.test(d.message)), `${overflow}: ${say(r)}`);
  }
});

test('auto height: the box takes its line, no overflow (unchanged)', () => {
  const r = run('height:auto');
  assert.deepEqual(unknowns(r), []);
  assert.deepEqual(errors(r), []);
  assert.ok(gap(r));
});

test('a line that can paint in the descent keeps the error: a background, box-shadow or outline on the link, a list marker', () => {
  for (const css of ['a{background:red}', 'a{background-image:linear-gradient(red,red)}', 'a{box-shadow:0 0 0 2px red}', 'a{outline:2px solid red}']) for (const overflow of ['hidden', 'visible']) {
    const r = run(`overflow:${overflow}`, {css});
    assert.deepEqual(unknowns(r), [], css);
    assert.ok(tracks(r).some(d => d.box === '.slot' && /255px but receives 250px/.test(d.message)), `${css} ${overflow}: ${say(r)}`);
  }
  const marker = run('overflow:hidden;display:list-item;list-style-type:disc;margin-left:20px', {inner: bare});
  assert.deepEqual(unknowns(marker), []);
  assert.ok(tracks(marker).some(d => /255px but receives 250px/.test(d.message)), say(marker));
});

test('text-decoration on the link or the box paints nothing on a line without text: exempt', () => {
  for (const css of ['a{text-decoration:underline 6px red}', '.slot{text-decoration:underline}', 'a{text-shadow:0 3px red}']) {
    const r = run('overflow:hidden', {css});
    assert.deepEqual(unknowns(r), [], css);
    assert.deepEqual(tracks(r), [], `${css}: ${say(r)}`);
  }
});
