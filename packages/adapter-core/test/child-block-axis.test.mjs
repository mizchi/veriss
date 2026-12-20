// ADR-0031: a child's summary gives its widths, not its height. Where the parent's block sizing needs the child's
// height, the layout stops; the state is read again without block sizing, and its inline-axis judgements are kept
// (the block axis stays Unknown), unless the inline axis may depend on heights.
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeStates, boundary} from '../src/index.mjs';
import {inferSummary} from 'veriss/component-summary';

const pageCSS = '*{margin:0}';
const rowCSS = '.row{display:grid;grid-template-columns:96px minmax(0,1fr) 96px;gap:8px;padding:0 12px}';
const row = inferSummary(analyzeStates({states: [{html: '<div class="row"><div class="a"></div><div class="mid"></div><div class="b"></div></div>', choices: {}}], css: rowCSS},
  {pageCSS, viewport: {min: 0, max: 1200}, host: {min: 0, max: 1200}, boxes: {'.a': {minInlineSize: 0}, '.b': {minInlineSize: 0}, '.mid': {minInlineSize: 16}}}), {component: 'Row'});
const parentOf = css => ({states: [{html: `<div class="p"><div class="side"></div>${boundary('component', 'Row', undefined, [], [], 12)}</div>`, choices: {}}], css});
const narrow = '.p{display:grid;grid-template-columns:100px minmax(0,1fr);gap:8px}';
const height = {min: 480, max: 900};
const run = (css, viewport, extra = {}) => analyzeStates(parentOf(css), {pageCSS, viewport, boxes: {'.side': {minInlineSize: 0}}, summaries: {Row: row}, ...extra});
const unknownsOf = r => [...r.unknowns, ...r.states.flatMap(s => s.report.diagnostics.filter(d => d.severity === 'unknown'))];
const blockUnknowns = r => unknownsOf(r).filter(u => u.code === 'U_LAYOUT_CHILD_SIZE' && u.axis === 'block');
const inlineChecks = r => (r.states[0].report.checks ?? []).filter(c => c.axis === 'inline' && c.box === '.__child0');

test('with a viewport height, a parent too narrow for the child is still E_LAYOUT_CHILD_HOST', () => {
  assert.equal(row.host.verified.map(r => r.minExact).join(), '248');
  const r = run(narrow, {min: 200, max: 1200, height});
  // (The state's status stays unknown, as any report with an Unknown in it: the finding is reported all the same.)
  assert.equal(r.status, 'unknown');
  const f = r.findings.find(f => f.code === 'E_LAYOUT_CHILD_HOST');
  assert.ok(f, JSON.stringify(r.findings.map(f => f.code)));
  assert.equal(f.line, 12);
  assert.equal(blockUnknowns(r).length, 1, JSON.stringify(unknownsOf(r)));
});

test('with a viewport height, a roomy parent verifies the widths and leaves only the block axis Unknown', () => {
  const r = run(narrow, {min: 400, max: 1200, height});
  assert.equal(r.status, 'unknown');
  assert.deepEqual(r.findings, []);
  assert.ok(unknownsOf(r).length > 0 && unknownsOf(r).every(u => u.code === 'U_LAYOUT_CHILD_SIZE' && u.axis === 'block'), JSON.stringify(unknownsOf(r)));
  assert.ok(inlineChecks(r).length > 0, 'the child\'s tag is checked on the inline axis');
});

test('control: where the inline axis may follow the height (vh, a scrollbar), the widths are not verified', () => {
  for (const [css, extra] of [[`${narrow}.p{min-height:50vh}`, {}], [narrow, {scrollbars: [{name: 'classic', inlineSize: 15, blockSize: 15}]}]]) {
    const r = run(css, {min: 400, max: 1200, height}, extra);
    assert.equal(r.status, 'unknown', css);
    assert.deepEqual(inlineChecks(r), [], css);
    assert.ok(blockUnknowns(r).length > 0, JSON.stringify(unknownsOf(r)));
    // Without a height the same parent is read on the inline axis: the control is not empty.
    const inline = run(css, {min: 400, max: 1200}, extra);
    assert.ok(inlineChecks(inline).length > 0, css);
  }
});
