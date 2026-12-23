import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// The root's own scrollbar (html { overflow-y: auto }) narrows the initial containing block only where it is shown:
// where the page is taller than the viewport. Where the page fits, auto shows no scrollbar and nothing is narrowed;
// where it scrolls, html, body and their children are laid out in the narrowed width (measured in Chromium with classic
// scrollbars and in WebKit with ::-webkit-scrollbar: e2e/layout-root-scrollbar.spec.mjs).
const classic = [{name: 'classic', inlineSize: 15, blockSize: 15}];
const viewport = {min: 320, max: 800, height: {min: 400, max: 900}};
const page = (css, options = {}) => analyzeHTML('<html lang="en"><body><main class="m"><div class="c"></div></main></body></html>',
  {name: 'P', css: `*{box-sizing:border-box;margin:0}${css}`, viewport, scrollbars: classic, integrity: true, ...options});
const errors = report => report.diagnostics.filter(d => d.severity !== 'warning').map(d => `${d.code} ${d.box} ${d.axis ?? ''}`);
// The constants of body's width (viewport width + constant) the report gives over the whole region.
const bodyWidths = report => new Set(report.sizes.filter(row => row.box.startsWith('body')).map(row => row.inlineSize.constant));

test('html { overflow-y: auto } on a short page shows no scrollbar: nothing narrowed, nothing protrudes', () => {
  for (const extra of ['', 'html,body{height:100%}']) {
    const report = page(`html{overflow-y:auto}.c{height:100px}${extra}`);
    assert.deepEqual(errors(report), [], extra);
    assert.equal(report.status, 'verified', extra);
    assert.deepEqual(bodyWidths(report), new Set(['0']), extra);
  }
});

test('html { overflow-y: auto } on a long page: the scrollbar narrows the page and the children are laid out inside it', () => {
  for (const extra of ['', 'html,body{height:100%}']) {
    const report = page(`html{overflow-y:auto}.c{height:2000px}${extra}`);
    assert.deepEqual(errors(report), [], extra);
    assert.equal(report.status, 'verified', extra);
    assert.deepEqual(bodyWidths(report), new Set(['-15']), extra);
  }
});

test('html { overflow-y: auto } where the page fits at some viewport heights: narrowed exactly where it overflows', () => {
  const report = page('html{overflow-y:auto}.c{height:700px}');
  assert.deepEqual(errors(report), []);
  assert.equal(report.status, 'verified');
  for (const row of report.sizes.filter(row => row.box.startsWith('body'))) {
    // Narrowed only where the 700px page is taller than the viewport: below a 700px viewport (715px with the
    // horizontal scrollbar's frame, which takes 15px of its height), unnarrowed only at 700px and above.
    if (row.inlineSize.constant === '-15') assert.ok(row.heightRange.max <= 715 && !row.heightRange.maxInclusive, JSON.stringify(row.heightRange));
    else assert.ok(row.heightRange.min >= 700 && row.heightRange.minInclusive, JSON.stringify(row.heightRange));
  }
  assert.deepEqual(bodyWidths(report), new Set(['0', '-15']));
});

test('html { overflow-y: scroll } always shows the scrollbar: the page is narrowed even when short', () => {
  const report = page('html{overflow-y:scroll}.c{height:100px}');
  assert.deepEqual(errors(report), []);
  assert.deepEqual(bodyWidths(report), new Set(['-15']));
});

test('100vw with html { overflow-y: auto }: warned only where the page scrolls (the scrollbar shows)', () => {
  const vw = h => page(`html{overflow-y:auto}.m{display:grid;grid-template-columns:minmax(0,1fr)}.c{height:${h}px;width:100vw}`, {integrity: undefined});
  const warned = report => (report.layoutWarnings ?? []).some(w => w.code === 'W_LAYOUT_VW_SCROLLBAR');
  assert.equal(warned(vw(100)), false);
  assert.equal(vw(100).status, 'verified');
  assert.equal(warned(vw(2000)), true);
});

test('where the scrollbar would make the page fit again, whether it shows is not decided: U_LAYOUT_SCROLLBAR', () => {
  // A square as wide as the page: at 800 × 790 it is 800px tall without the scrollbar (it scrolls) and 785px with it
  // (it fits).
  const report = page('html{overflow-y:auto}.m{display:grid;grid-template-columns:minmax(0,1fr)}.c{aspect-ratio:1/1}', {viewport: {min: 320, max: 800, height: {min: 780, max: 900}}});
  assert.equal(report.status, 'unknown', JSON.stringify(report.diagnostics.map(d => d.message)));
  assert.ok(report.diagnostics.some(d => d.code === 'U_LAYOUT_SCROLLBAR'), JSON.stringify(report.diagnostics.map(d => d.code)));
  assert.ok(!report.diagnostics.some(d => d.code === 'E_LAYOUT_PROTRUSION'));
});
