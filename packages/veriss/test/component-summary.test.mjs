// ADR-0031 stage 1: a component's summary, the host widths (the inline size a parent allocates to its root) where every
// state fits, where one overflows and where the analysis is Unknown, with exact rational ends.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';
import {inferSummary, viewportDependent} from '../src/component-summary.mjs';

const page = '*{margin:0}body{display:block}';
const analyze = (css, html, options = {}) => analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'C', css: page + css, viewport: {min: 0, max: 1200}, ...options});
const tall = {viewport: {min: 0, max: 1200, height: {min: 300, max: 900}}};
const interval = r => `${r.minInclusive ? '[' : '('}${r.minExact}, ${r.maxExact}${r.maxInclusive ? ']' : ')'}`;
const shape = summary => ({
  verified: summary.host.verified.map(interval),
  violated: summary.host.violated.map(r => `${interval(r)} ${r.reason.code} ${r.reason.box}`),
  unknown: summary.host.unknown.map(r => `${interval(r)} ${r.reason.code}`),
});

const rowCSS = '.row{display:grid;grid-template-columns:96px minmax(0,1fr) 96px;gap:8px;padding:0 12px}';
const row = '<div class="row"><div class="a"></div><div class="mid"></div><div class="b"></div></div>';
const cells = mid => ({'.a': {minInlineSize: 0}, '.b': {minInlineSize: 0}, '.mid': {minInlineSize: mid}});

test('three columns 96px / minmax(0, 1fr) / 96px: verified from 248px, the tracks overflow below 232px', () => {
  const summary = inferSummary([analyze(rowCSS, row, {boxes: cells(16)})], {component: 'Row', file: 'row.html', css: page + rowCSS});
  assert.deepEqual(shape(summary), {
    verified: ['[248, 1200]'],
    violated: ['[0, 24) E_LAYOUT_BOX_EDGES .row', '[24, 232) E_LAYOUT_TRACKS .row', '[232, 248) E_LAYOUT_CONTENT .mid'],
    unknown: [],
  });
  assert.equal(interval(summary.host.analyzed), '[0, 1200]');
  assert.deepEqual({display: summary.root.display, fills: summary.root.fills}, {display: 'grid', fills: true});
  assert.equal(summary.version, 1);
  assert.equal(summary.kind, 'summary');
  assert.equal(summary.component, 'Row');
  assert.equal(summary.file, 'row.html');
  assert.deepEqual(summary.slots, []);
  assert.deepEqual(summary.dependencies, []);
  assert.match(summary.fingerprint, /^[0-9a-f]{64}$/);
});

test('every state counts: the state that needs more decides, and its choices are the reason', () => {
  const states = [
    {choices: {wide: false}, report: analyze(rowCSS, row, {boxes: cells(16)})},
    {choices: {wide: true}, report: analyze(rowCSS, row, {boxes: cells(40)})},
  ];
  const summary = inferSummary({states, unknowns: []}, {css: page + rowCSS});
  assert.deepEqual(summary.host.verified.map(interval), ['[272, 1200]']);
  const narrow = summary.host.violated.find(r => r.minExact === '248');
  assert.equal(interval(narrow), '[248, 272)');
  assert.deepEqual(narrow.reason.choices, {wide: true});
  assert.equal(narrow.reason.code, 'E_LAYOUT_CONTENT');
});

test('an Unknown over part of the widths is Unknown there and verified elsewhere', () => {
  const css = 'table{width:100%;box-sizing:border-box;border-spacing:0}td{padding:0;height:10px}.c1{width:200px}.c2{width:100px}';
  const summary = inferSummary([analyze(css, '<table><tr><td class="c1"></td><td class="c2"></td></tr></table>', tall)], {css: page + css});
  assert.deepEqual(shape(summary), {verified: ['[300, 1200]'], violated: [], unknown: ['[0, 300) U_LAYOUT_TABLE']});
});

test('an end that is not an integer is exact: 3fr / 7fr columns with a 50px box fit from 500/3px', () => {
  const css = '.row{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,7fr)}.row>div{height:10px}.row i{display:block;width:50px;height:4px}';
  const summary = inferSummary([analyze(css, '<div class="row"><div><i></i></div><div></div></div>', tall)], {css: page + css});
  assert.deepEqual(summary.host.verified.map(interval), ['[500/3, 1200]']);
  assert.equal(summary.host.verified[0].min, 500 / 3);
  assert.deepEqual(summary.host.violated.map(interval), ['[0, 500/3)']);
});

test('an Unknown with no range, or no evidence that the CSS ignores the viewport, makes every width Unknown', () => {
  const geometry = analyze('.row{display:grid}.row>div{height:10px}', '<div class="row"><div></div></div>');
  assert.ok(geometry.diagnostics.some(d => d.code === 'U_LAYOUT_GEOMETRY' && !d.range));
  assert.deepEqual(shape(inferSummary([geometry], {css: page})), {verified: [], violated: [], unknown: ['[0, 1200] U_LAYOUT_GEOMETRY']});
  const fits = analyze(rowCSS, row, {boxes: cells(16)});
  assert.deepEqual(shape(inferSummary([fits])).unknown, ['[0, 1200] U_SUMMARY_VIEWPORT']);
  const media = `${rowCSS}@media (min-width: 600px){.row{gap:4px}}`;
  assert.deepEqual(shape(inferSummary([analyze(media, row, {boxes: cells(16)})], {css: page + media})).unknown, ['[0, 1200] U_SUMMARY_VIEWPORT']);
  // An adapter's Unknown of the whole component (no range) covers every width that no state violates.
  const unmeasured = shape(inferSummary({states: [{choices: {}, report: fits}], unknowns: [{code: 'U_TEXT_NOT_MEASURED', message: 'x'}]}, {css: page + rowCSS}));
  assert.deepEqual(unmeasured.unknown, ['[248, 1200] U_TEXT_NOT_MEASURED']);
  assert.equal(unmeasured.violated.length, 3);
  // No state at all: nothing was analysed.
  assert.deepEqual(shape(inferSummary({states: []})).unknown.map(u => u.split(' ').at(-1)), ['U_SUMMARY_ROOT']);
});

test('an input host range stands for the viewport: no CSS evidence is needed', () => {
  const fits = analyze(rowCSS, row, {boxes: cells(16), viewport: {min: 300, max: 800}});
  const summary = inferSummary({states: [{choices: {}, report: fits}], host: {mode: 'fill', min: 300, max: 800}});
  assert.deepEqual(shape(summary), {verified: ['[300, 800]'], violated: [], unknown: []});
});

test('a root that does not fill its allocation (a % width, inline margins) says fills: false', () => {
  const css = `${rowCSS}.row{width:50%}`;
  assert.equal(inferSummary([analyze(css, row, {boxes: cells(16)})], {css: page + css}).root.fills, false);
  const margin = `${rowCSS}.row{margin:0 10px}`;
  assert.equal(inferSummary([analyze(margin, row, {boxes: cells(16)})], {css: page + margin}).root.fills, false);
});

test('the fingerprint is a function of the inputs', () => {
  const report = analyze(rowCSS, row, {boxes: cells(16)});
  const base = {component: 'Row', file: 'row.html', source: 'a', css: page + rowCSS};
  const a = inferSummary([report], base).fingerprint;
  assert.equal(inferSummary([report], {...base}).fingerprint, a);
  assert.notEqual(inferSummary([report], {...base, source: 'b'}).fingerprint, a);
  assert.notEqual(inferSummary([report], {...base, dependencies: [{component: 'X', file: 'x', fingerprint: '0'}]}).fingerprint, a);
});

test('viewportDependent reads @media, viewport units and position: fixed', () => {
  for (const css of ['@media (min-width:1px){}', '.a{width:50vw}', '.a{width:10dvi}', '.a{position: fixed}']) assert.equal(viewportDependent(css), true, css);
  for (const css of ['.a{width:50%}', '@container (min-width:1px){}', '.view{width:1px}']) assert.equal(viewportDependent(css), false, css);
});

test('no width the report finds an error or an Unknown at is verified', () => {
  const num = t => { const [n, d = '1'] = String(t).split('/'); return Number(n) / Number(d); };
  const meets = (x, y) => num(x.minExact) < num(y.maxExact) && num(y.minExact) < num(x.maxExact) || (x.minExact === y.maxExact && x.minInclusive && y.maxInclusive) || (y.minExact === x.maxExact && y.minInclusive && x.maxInclusive);
  const tableCSS = 'table{width:100%;box-sizing:border-box;border-spacing:0}td{padding:0;height:10px}.c1{width:200px}.c2{width:100px}';
  const frCSS = '.row{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,7fr)}.row>div{height:10px}.row i{display:block;width:50px;height:4px}';
  for (const [css, report] of [
    [rowCSS, analyze(rowCSS, row, {boxes: cells(16)})],
    [tableCSS, analyze(tableCSS, '<table><tr><td class="c1"></td><td class="c2"></td></tr></table>', tall)],
    [frCSS, analyze(frCSS, '<div class="row"><div><i></i></div><div></div></div>', tall)],
  ]) {
    const summary = inferSummary([report], {css: page + css});
    assert.ok(summary.host.verified.length, css);
    for (const d of report.diagnostics.filter(d => d.range)) for (const v of summary.host.verified) assert.ok(!meets(d.range, v), `${d.code} ${interval(d.range)} meets verified ${interval(v)}`);
  }
});
