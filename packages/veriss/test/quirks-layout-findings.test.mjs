import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// checkDoctype in quirks mode: the layout is computed in standards mode, which the page is not rendered in, so its
// layout findings are not reported as findings. They move to quirksLayout, an Unknown (U_HTML_QUIRKS_LAYOUT) says so,
// and E_HTML_QUIRKS_MODE keeps the report from passing. Measured in Chromium, Firefox and WebKit (document written into
// an about:blank iframe): a 100×60 image alone in a 100px wide div makes the div 64px (65.6px in Firefox) tall in
// standards mode and 60px in quirks mode, where a line box with no text has no strut, so the
// W_LAYOUT_IMAGE_BASELINE_GAP computed in standards mode is wrong there.
const page = '<html lang="en"><body><div class="w"><img src="a.png" alt="" width="100" height="60"></div></body></html>';
const run = (html, extra = {}) => analyzeHTML(html, {name: 'P', css: '*{margin:0}.w{width:100px}', viewport: {min: 320, max: 320, height: {min: 400, max: 400}}, ...extra});
const layout = code => /^[EWU]_LAYOUT_/.test(code) || code === 'W_CSS_UNITLESS_LENGTH';
const codes = list => (list ?? []).map(d => d.code);

test('in quirks mode the standards-mode layout findings move to quirksLayout, with an Unknown saying so', () => {
  const plain = run(page);
  const moved = [...codes(plain.diagnostics), ...codes(plain.layoutWarnings)].filter(layout);
  assert.ok(moved.includes('W_LAYOUT_IMAGE_BASELINE_GAP'), moved.join());
  const r = run(page, {checkDoctype: true});
  assert.deepEqual([...codes(r.diagnostics), ...codes(r.layoutWarnings)].filter(c => layout(c)), []);
  assert.deepEqual(codes(r.quirksLayout).sort(), moved.sort());
  const u = r.diagnostics.find(d => d.code === 'U_HTML_QUIRKS_LAYOUT');
  assert.equal(u?.severity, 'unknown');
  assert.match(u.message, new RegExp(`${moved.length} layout finding`));
  // Never a pass: the quirks-mode error stays.
  assert.ok(codes(r.diagnostics).includes('E_HTML_QUIRKS_MODE'));
  assert.equal(r.status, 'violated');
  assert.equal(r.ok, false);
});

test('findings that do not depend on the layout mode stay', () => {
  const r = run(page.replace(' lang="en"', ''), {checkDoctype: true});
  const plain = run(page.replace(' lang="en"', ''));
  const kept = codes(plain.diagnostics).filter(c => !layout(c));
  for (const c of kept) assert.ok(codes(r.diagnostics).includes(c), c);
});

test('in standards mode, and without checkDoctype, nothing moves', () => {
  for (const r of [run('<!doctype html>' + page, {checkDoctype: true}), run(page), run(page, {checkDoctype: false})]) {
    assert.equal(r.quirksLayout, undefined);
    assert.ok(codes(r.layoutWarnings).includes('W_LAYOUT_IMAGE_BASELINE_GAP'));
    assert.ok(!codes(r.diagnostics).includes('U_HTML_QUIRKS_LAYOUT'));
  }
});

test('a quirks-mode document with no layout findings gets no Unknown', () => {
  const r = analyzeHTML('<html lang="en"><body><div class="k"></div></body></html>', {name: 'P', css: 'html,body{display:block;margin:0}.k{display:block;height:20px}', viewport: {min: 300, max: 300, height: {min: 250, max: 250}}, checkDoctype: true});
  assert.ok(!codes(r.diagnostics).includes('U_HTML_QUIRKS_LAYOUT'), codes(r.diagnostics).join());
  assert.equal(r.quirksLayout, undefined);
});

// E_LAYOUT_IMAGE_SIZE_UNDECLARED is judged on the declarations, not the layout, and holds in quirks mode, except a
// percentage height: quirks mode resolves it against the nearest ancestor with a height (here the viewport). Measured
// in Chromium, Firefox and WebKit with the file pending: an img with width: 100px in an auto-height div is 0px tall in
// both modes; with height: 100% as well, 0px in standards mode and 400px (the viewport) in quirks mode.
const imagePage = img => `<html lang="en"><body><div class="w">${img}</div></body></html>`;
const imageRun = (img, extra = {}) => analyzeHTML(imagePage(img), {name: 'P', css: '*{margin:0}.w{width:200px}', viewport: {min: 320, max: 320, height: {min: 400, max: 400}}, ...extra});

test('an undeclared image size stays a finding in quirks mode', () => {
  const r = imageRun('<img src="a.png" alt="" style="width:100px">', {checkDoctype: true});
  assert.ok(codes(r.diagnostics).includes('E_LAYOUT_IMAGE_SIZE_UNDECLARED'), codes(r.diagnostics).join());
  assert.ok(!codes(r.quirksLayout).includes('E_LAYOUT_IMAGE_SIZE_UNDECLARED'));
});

test('an image whose missing height is a percentage moves: quirks mode resolves it', () => {
  for (const img of ['<img src="a.png" alt="" style="width:100px;height:100%">', '<img src="a.png" alt="" width="100" height="100%">']) {
    const plain = imageRun(img);
    assert.ok(codes(plain.diagnostics).includes('E_LAYOUT_IMAGE_SIZE_UNDECLARED'), img);
    const r = imageRun(img, {checkDoctype: true});
    assert.ok(!codes(r.diagnostics).includes('E_LAYOUT_IMAGE_SIZE_UNDECLARED'), img);
    assert.ok(codes(r.quirksLayout).includes('E_LAYOUT_IMAGE_SIZE_UNDECLARED'), img);
  }
});

// Quirks mode resolving the height declares the image only where the width follows: declared, or from a ratio.
// Measured with the file pending (quirks mode): height: 100% alone is 0×400 (the width still waits for the file);
// with aspect-ratio: 2 it is 800×400.
test('a percentage height with no width and no ratio stays: quirks mode still leaves the width to the file', () => {
  const r = imageRun('<img src="a.png" alt="" style="height:100%">', {checkDoctype: true});
  assert.ok(codes(r.diagnostics).includes('E_LAYOUT_IMAGE_SIZE_UNDECLARED'), codes(r.diagnostics).join());
});

test('a percentage height with a ratio moves: quirks mode declares both axes', () => {
  const img = '<img src="a.png" alt="" style="height:100%;aspect-ratio:2">';
  assert.ok(codes(imageRun(img).diagnostics).includes('E_LAYOUT_IMAGE_SIZE_UNDECLARED'));
  const r = imageRun(img, {checkDoctype: true});
  assert.ok(codes(r.quirksLayout).includes('E_LAYOUT_IMAGE_SIZE_UNDECLARED'), codes(r.diagnostics).join());
});
