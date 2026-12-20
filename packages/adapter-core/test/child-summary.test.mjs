// ADR-0031 stage 2: the summaries option checks the child components an adapter marks (<!--isle-boundary:component X-->)
// against their summaries, in place of leaving them out (Unknown).
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeStates, boundary} from '../src/index.mjs';
import {lint} from '../src/lint.mjs';
import {inferSummary} from 'veriss/component-summary';

const pageCSS = '*{margin:0}';
const rowCSS = '.row{display:grid;grid-template-columns:96px minmax(0,1fr) 96px;gap:8px;padding:0 12px}';
const row = analyzeStates({states: [{html: '<div class="row"><div class="a"></div><div class="mid"></div><div class="b"></div></div>', choices: {}}], css: rowCSS},
  {pageCSS, viewport: {min: 0, max: 1200}, host: {min: 0, max: 1200}, boxes: {'.a': {minInlineSize: 0}, '.b': {minInlineSize: 0}, '.mid': {minInlineSize: 16}}});
const child = inferSummary(row, {component: 'Row', file: 'Row.tsrx'});
const css = '.p{display:grid;grid-template-columns:100px minmax(0,1fr);gap:8px}';
// The adapter could not read the child here, and said so with an Unknown that names it.
const parent = {states: [{html: `<div class="p"><div class="side"></div>${boundary('component', 'Row', undefined, [], [], 12)}</div>`, choices: {}}], css,
  unknowns: [{code: 'U_TEST_CHILD_COMPONENT', message: '<Row>: its markup is analysed with that component, not here', child: 'Row'}]};
const run = (viewport, extra = {}) => analyzeStates(parent, {pageCSS, viewport, boxes: {'.side': {minInlineSize: 0}}, ...extra});

test('the child\'s summary replaces the Unknown of its tag: too narrow is E_LAYOUT_CHILD_HOST at the tag\'s line', () => {
  assert.deepEqual(child.host.verified.map(r => r.minExact), ['248']);
  assert.deepEqual(run({min: 0, max: 1200}).unknowns.map(u => u.code), ['U_TEST_CHILD_COMPONENT']);
  const r = run({min: 0, max: 1200}, {summaries: {Row: child}});
  assert.equal(r.status, 'violated');
  assert.deepEqual(r.unknowns, []);
  const f = r.findings.find(f => f.code === 'E_LAYOUT_CHILD_HOST');
  assert.ok(f, JSON.stringify(r.findings.map(f => f.code)));
  assert.equal(f.box, '<Row>');
  assert.equal(f.line, 12);
  assert.deepEqual(r.dependencies, [{component: 'Row', file: 'Row.tsrx', fingerprint: child.fingerprint}]);
  const m = lint(r, {file: 'Parent.tsrx'}).find(m => m.code === 'E_LAYOUT_CHILD_HOST');
  assert.deepEqual([m.severity, m.line], ['error', 12]);
});

test('a parent that gives enough is verified; a summary for another name changes nothing', () => {
  assert.equal(run({min: 356, max: 1200}, {summaries: {Row: child}}).status, 'verified');
  const other = run({min: 356, max: 1200}, {summaries: {Card: child}});
  assert.equal(other.status, 'unknown');
  assert.deepEqual(other.dependencies ?? [], []);
});

test('a child checked by its summary still renders elements a selector of the parent can reach (E_SCOPE_REACHES), and its box is not one of the parent\'s elements', () => {
  const run = (css, summaries) => analyzeStates({states: [{html: `<ul class="list">${boundary('component', 'Item', undefined, [], [], 4)}</ul>`, choices: {}}], css, scope: {mode: 'global', owned: ['list']}},
    {pageCSS: '*{margin:0}', viewport: {min: 320, max: 800}, summaries});
  const scope = r => [...new Set(r.findings.map(f => f.code).filter(c => /^E_SCOPE_/.test(c)))];
  const item = inferSummary(analyzeStates({states: [{html: '<li class="item">x</li>', choices: {}}], css: ''}, {pageCSS: '*{margin:0}', host: {min: 0, max: 800}, assumeText: true}), {component: 'Item'});
  for (const summaries of [{}, {Item: item}]) {
    assert.deepEqual(scope(run('.list > li { padding: 4px; }', summaries)), ['E_SCOPE_REACHES'], Object.keys(summaries).join());
    assert.deepEqual(scope(run('.list > div { padding: 4px; }', summaries)), ['E_SCOPE_REACHES'], Object.keys(summaries).join());
  }
});

test('the assumptions a child\'s summary was made under are the parent\'s too', () => {
  const item = inferSummary(analyzeStates({states: [{html: '<li class="item">{x}</li>', choices: {}}], css: '', assumptions: ['the item\'s text is placeholder text']}, {pageCSS: '*{margin:0}', host: {min: 0, max: 800}, assumeText: true}), {component: 'Item'});
  assert.ok(item.assumptions.includes('the item\'s text is placeholder text'), item.assumptions.join('\n'));
  const r = analyzeStates({states: [{html: `<ul class="list">${boundary('component', 'Item', undefined, [], [], 4)}</ul>`, choices: {}}], css: ''}, {pageCSS: '*{margin:0}', viewport: {min: 320, max: 800}, summaries: {Item: item}});
  assert.ok(r.coverage.assumptions.includes('<Item> (by its summary): the item\'s text is placeholder text'), r.coverage.assumptions.join('\n'));
});
