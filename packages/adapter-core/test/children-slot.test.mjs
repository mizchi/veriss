// ADR-0031 stage 3: {children} (a children boundary) is a slot, not placeholder text; a parent's children for a child
// with a summary (<!--isle-children:K-->…<!--/isle-children:K--> after the child's boundary) are checked at the width
// of the child's slot.
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeStates, boundary} from '../src/index.mjs';
import {lint} from '../src/lint.mjs';
import {inferSummary} from 'veriss/component-summary';

const pageCSS = '*{margin:0}';
const frameCSS = '.body{padding:0 8px}';
const frameHTML = body => `<section class="frame"><h2 class="t"></h2><div class="body">${body}</div></section>`;
const slot = boundary('slot', 'children', undefined, [], [], 5);
const frame = (options, body = slot, css = frameCSS) => analyzeStates({states: [{html: frameHTML(body), choices: {}}], css}, {pageCSS, boxes: {'.t': {minInlineSize: 0}}, ...options});

test('on its own, {children} in a block is an OBLIGATION, and the frame is verified on its own boxes', () => {
  const r = frame({viewport: {min: 320, max: 1200}});
  assert.equal(r.status, 'verified', JSON.stringify([...r.unknowns, ...r.findings]));
  const o = r.findings.find(f => f.code === 'OBLIGATION');
  assert.ok(o, JSON.stringify(r.findings.map(f => f.code)));
  assert.equal(o.severity, 'info');
  const m = lint(r, {file: 'Frame.tsrx'}).find(m => m.code === 'OBLIGATION');
  assert.deepEqual([m.severity, m.line], ['info', 5]);
  // {children} in a grid: each child is an item of its own, so the slot's width depends on what is passed.
  const grid = frame({viewport: {min: 320, max: 1200}}, slot, `${frameCSS}.body{display:grid}`);
  assert.equal(grid.status, 'unknown');
  assert.ok(grid.states[0].report.diagnostics.some(d => d.code === 'U_LAYOUT_SLOT_SIZE'));
});

const summary = inferSummary(frame({viewport: {min: 0, max: 1200}, host: {min: 0, max: 1200}}), {component: 'Frame', file: 'Frame.tsrx'});
const parent = (width, viewport = {min: 100, max: 1200}) => analyzeStates({
  states: [{html: `<main>${boundary('component', 'Frame', undefined, [], [], 9)}<!--isle-children:0--><div class="row" data-veriss-src-line="10"></div><!--/isle-children:0--></main>`, choices: {}}],
  css: `.row{width:${width}px}`}, {pageCSS, viewport, summaries: {Frame: summary}});

test('children that do not fit the slot are reported at their own line in the parent, with the slot in via', () => {
  assert.equal(summary.slots.length, 1);
  const r = parent(300);
  assert.equal(r.status, 'violated');
  const f = r.findings.find(f => f.severity === 'error');
  assert.ok(f, JSON.stringify(r.findings.map(f => f.code)));
  assert.equal(f.line, 10);
  assert.equal(f.via[0].slot.component, 'Frame');
  // slot(a(v)) = v - 16 < 300 below 316px
  assert.equal(f.range.maxExact, '316');
});

test('children that fit are verified', () => {
  const r = parent(60);
  assert.equal(r.status, 'verified', JSON.stringify([...r.unknowns, ...r.findings, ...r.states.flatMap(s => s.report.diagnostics)]));
});

test('the markup a parent passes is the parent\'s: its selectors that match it are not unmatched, and a selector matching nothing still is', () => {
  const r = analyzeStates({
    states: [{html: `<main class="p">${boundary('component', 'Frame', undefined, [], [], 9)}<!--isle-children:0--><div class="row"><b class="cell"></b></div><!--/isle-children:0--></main>`, choices: {}}],
    css: '.row{width:60px}.p .row{color:red}.p .cell{color:red}.row > .cell{color:red}.p > .row{color:red}.nothing{color:red}',
  }, {pageCSS, viewport: {min: 320, max: 1200}, summaries: {Frame: summary}, selectors: true});
  const warnings = r.states.flatMap(s => s.report.selectors?.warnings ?? []).map(w => `${w.code} ${w.selector}`).sort();
  // (.p > .row is not reported: the child's root, behind its boundary in .p, is an element the check does not see.)
  assert.deepEqual(warnings, ['W_CSS_SELECTOR_UNMATCHED .nothing']);
});

test('children with a control are checked with the accessibility checks on: their analysis does not fail on the inline axis', () => {
  const r = analyzeStates({
    states: [{html: `<main>${boundary('component', 'Frame', undefined, [], [], 9)}<!--isle-children:0--><div class="g" data-veriss-src-line="10"><button type="button">Add</button></div><!--/isle-children:0--></main>`, choices: {}}],
    css: '.g{display:grid}'}, {pageCSS, viewport: {min: 320, max: 1200}, summaries: {Frame: summary}, assumeText: true, accessibility: true});
  const messages = r.states[0].report.diagnostics.map(d => d.message);
  assert.ok(!messages.some(m => /inherited values|analysis of this state failed/.test(m)), messages.join('\n'));
});
