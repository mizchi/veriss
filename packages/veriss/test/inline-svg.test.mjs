import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import { analyzeHTML, analyzeInlineSVG } from '../src/html.mjs';

const svg = (shape, attrs = 'role="img" aria-label="Signal"') =>
  '<svg viewBox="-10 -10 20 20" ' + attrs + '>' + shape + '</svg>';
const rect = '<rect x="-10" y="-10" width="20" height="20"/>';
const codes = (r) => r.diagnostics.map((d) => d.code);

test('authored SVG art fits its explicit bounds including strokes and group translation', () => {
  assert.equal(analyzeInlineSVG(svg(rect)).status, 'verified');
  const bad = analyzeInlineSVG(svg('<g transform="translate(1 0)">' + rect + '</g>'));
  assert.deepEqual(codes(bad), ['E_SVG_BOUNDS']);
  assert.equal(bad.diagnostics[0].path, 'svg[1]/g[1]/rect[1]');
  assert.deepEqual(codes(analyzeInlineSVG(svg('<circle r="10" fill="none" stroke="red"/>'))), [
    'E_SVG_BOUNDS',
  ]);
  assert.equal(
    analyzeInlineSVG(svg(rect), { bounds: { x: -20, y: -20, width: 40, height: 40 } }).status,
    'verified',
  );
  assert.deepEqual(codes(analyzeInlineSVG(svg(rect), { bounds: { x: 0, y: 0, width: 10, height: 10 } })), [
    'E_SVG_BOUNDS',
  ]);
  assert.equal(analyzeInlineSVG(svg('<ellipse rx="10" ry="4"/>')).status, 'verified');
  assert.equal(
    analyzeInlineSVG(svg('<line x1="-9" x2="9" stroke="red" stroke-width="2" stroke-linecap="round"/>'))
      .status,
    'verified',
  );
});

test('a local rectangular clip can bound complex art, unsupported paint stays unknown', () => {
  const clip = '<defs><clipPath id="crop"><rect x="-8" y="-8" width="16" height="16"/></clipPath></defs>';
  assert.equal(
    analyzeInlineSVG(svg(clip + '<g clip-path="url(#crop)"><path d="M-50 0 Q0 35 50 0"/></g>')).status,
    'verified',
  );
  for (const shape of [
    '<use href="#x"/>',
    '<text>test</text>',
    '<rect width="50%" height="3"/>',
    '<circle r="2" filter="url(#shadow)"/>',
    '<g transform="rotate(20)">' + rect + '</g>',
  ]) {
    assert.ok(codes(analyzeInlineSVG(svg(shape))).includes('U_SVG_BOUNDS'), shape);
  }
  assert.equal(analyzeInlineSVG(svg('<path d="M-9 0 Q0 9 9 0 Z"/>')).status, 'verified');
  assert.equal(analyzeInlineSVG(svg('<path d="M-9 0 Q0 30 9 0 Z"/>')).status, 'unknown');
  assert.ok(codes(analyzeInlineSVG(svg(rect), { css: 'rect { x: 100px }' })).includes('U_SVG_BOUNDS'));
});

test('informative SVGs need a name; hidden decorative SVGs cannot contain keyboard stops', () => {
  assert.deepEqual(codes(analyzeInlineSVG(svg(rect, 'role="img"'))), ['E_A11Y_SVG_NAME']);
  assert.equal(analyzeInlineSVG(svg('<title>Receiver</title>' + rect, '')).status, 'verified');
  const label = '<span id="caption">Receiver</span>';
  assert.equal(
    analyzeInlineSVG(label + svg(rect, 'role="img" aria-labelledby="caption"')).status,
    'verified',
  );
  assert.ok(
    codes(analyzeInlineSVG(svg(rect, 'role="img" aria-labelledby="missing"'))).includes('E_A11Y_SVG_NAME'),
  );
  assert.equal(analyzeInlineSVG('<div aria-hidden="true">' + svg(rect, '') + '</div>').status, 'verified');
  const hidden = analyzeInlineSVG(svg('<a href="/"><circle r="2"/></a>', 'aria-hidden="true"'));
  assert.ok(codes(hidden).includes('E_A11Y_SVG_HIDDEN_FOCUS'));
  assert.equal(analyzeInlineSVG(svg(rect, 'aria-hidden="true" tabindex="-1"')).status, 'verified');
});

test('analyzeHTML opts into SVG rules and keeps the default layout report unchanged', () => {
  const html = '<main>' + svg('<rect x="9" width="3" height="3"/>') + '</main>';
  const options = { css: '', viewport: { min: 320, max: 640 } };
  assert.ok(!codes(analyzeHTML(html, options)).includes('E_SVG_BOUNDS'));
  assert.ok(codes(analyzeHTML(html, { ...options, inlineSVG: true })).includes('E_SVG_BOUNDS'));
});

test('straight filled paths have exact rectangle and triangle witnesses; unsupported curves stay conservative', () => {
  assert.deepEqual(codes(analyzeInlineSVG(svg('<path d="M0 0h12v6H0z"/>'))), ['E_SVG_BOUNDS']);
  assert.deepEqual(codes(analyzeInlineSVG(svg('<path d="m0 0 12 1 -8 5z"/>'))), ['E_SVG_BOUNDS']);
  assert.equal(analyzeInlineSVG(svg('<path d="M0 0 C-9 -9 9 9 4 5 Z"/>')).status, 'verified');
  assert.equal(
    analyzeInlineSVG(svg(rect), { css: 'svg {display:block;width:32px;height:32px}' }).status,
    'verified',
  );
  assert.notEqual(
    analyzeInlineSVG(svg('<g transform="translate(1,,0)">' + rect + '</g>')).status,
    'verified',
  );
  assert.equal(analyzeInlineSVG('<div inert>' + svg(rect, '') + '</div>').status, 'verified');
});

test('unsupported context, ambiguous names, invisible decorations and traversal budgets stay distinct', () => {
  assert.equal(analyzeInlineSVG(svg(rect, 'role="presentation"')).status, 'verified');
  assert.equal(analyzeInlineSVG(svg(rect, 'role="presentation" tabindex="0"')).status, 'unknown');
  assert.equal(
    analyzeInlineSVG(
      svg('<title id="empty"></title>' + rect, 'role="img" aria-labelledby="empty" aria-label="Fallback"'),
    ).status,
    'unknown',
  );
  assert.equal(
    analyzeInlineSVG('<div aria-hidden="true">' + svg('<g tabindex="0">' + rect + '</g>') + '</div>').status,
    'violated',
  );
  for (const source of [
    '<style>rect { width: 200px }</style>',
    '<script></script>',
    '<link rel="stylesheet" href="a.css">',
  ]) {
    assert.ok(codes(analyzeInlineSVG(source + svg(rect))).includes('U_SVG_BOUNDS'));
  }
  assert.equal(analyzeInlineSVG('<g>'.repeat(70) + svg(rect) + '</g>'.repeat(70)).status, 'unknown');
  assert.throws(
    () => analyzeInlineSVG(svg(rect), { bounds: { x: 0, y: 0, width: -2, height: 8 } }),
    TypeError,
  );
});

test('conditional and stylesheet-driven exposure does not produce a false keyboard or name error', () => {
  for (const html of [
    svg('<g display="none" tabindex="0">' + rect + '</g>', 'aria-hidden="true"'),
    '<style>svg { DISPLAY:none }</style>' + svg(rect, ''),
    svg('<switch><g systemLanguage="zz" tabindex="0"/></switch>', 'aria-hidden="true"'),
  ]) {
    const result = analyzeInlineSVG(html);
    assert.equal(result.status, 'unknown');
    assert.ok(!result.diagnostics.some((d) => d.severity === 'error'));
  }
});
