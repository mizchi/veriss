// ADR-0031, accessibility in a summary: the host verdicts are the layout's alone; the accessibility findings that
// change with the width (target size) have a column of their own (summary.accessibility), which the parent checks at
// the width it gives the child, and the children passed at the width of the slot. The reference is the same markup
// expanded in the parent.
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeStates, boundary} from '../src/index.mjs';
import {inferSummary} from 'veriss/component-summary';

const pageCSS = '*{margin:0}';
const height = {min: 480, max: 900};
// Two buttons, each 10% of the host wide and a line (24px, assumeText) tall, side by side: under 24px wide (and too
// close) below 240px.
const pair = {html: '<div class="w"><button type="button" class="b">+</button><button type="button" class="b">-</button></div>',
  css: '.w{display:flex}.b{display:block;width:10%;flex:none;padding:0;border:0;overflow:hidden}'};
const summarize = (name, component, {blocks = true, slotted = false} = {}) => inferSummary(analyzeStates(component, {pageCSS, host: {min: 0, max: 1200}, accessibility: true, assumeText: true}), {component: name, file: `${name}.tsrx`, css: pageCSS + component.css,
  ...(blocks ? {blocks: analyzeStates(component, {pageCSS, host: {min: 0, max: 1200}, accessibility: true, assumeText: true, ...(slotted ? {viewport: {min: 0, max: 1200, height: {min: 0, max: 100000}}, slotHeights: true, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}]} : {viewport: {min: 0, max: 1200, height}})})} : {})});
const pairSummary = summarize('Pair', {states: [{html: pair.html, choices: {}}], css: pair.css});
const viewport = {min: 200, max: 1200, height};
const parentCSS = '.p{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr)}';
const placed = (summary, css = parentCSS) => analyzeStates({states: [{html: `<main class="p"><div class="side"></div>${boundary('component', 'Pair', undefined, [], [], 3)}</main>`, choices: {}}], css},
  {pageCSS, viewport, accessibility: true, assumeText: true, boxes: {'.side': {minInlineSize: 0}}, summaries: {Pair: summary}});
const expanded = (css = parentCSS) => analyzeStates({states: [{html: `<main class="p"><div class="side"></div>${pair.html}</main>`, choices: {}}], css: pair.css + css},
  {pageCSS, viewport, accessibility: true, assumeText: true, boxes: {'.side': {minInlineSize: 0}}});
const rows = (r, code) => r.states[0].report.diagnostics.filter(d => d.code === code);
// The widths a code covers, as [min, max] pairs merged (the expansion reports one per button).
const widths = list => { const sorted = list.map(d => [d.range.min, d.range.max]).sort((a, b) => a[0] - b[0]); const out = [];
  for (const [a, b] of sorted) { const last = out.at(-1); if (last && a <= last[1]) last[1] = Math.max(last[1], b); else out.push([a, b]); } return out; };

test('a summary\'s host verdicts are the layout\'s; the target size has a column of its own, by host width', () => {
  assert.deepEqual(pairSummary.host.violated, []);
  assert.deepEqual(pairSummary.host.unknown, []);
  assert.ok(pairSummary.accessibility.violated.some(p => p.reason.code === 'E_A11Y_TARGET_SIZE' && p.maxExact === '240'), JSON.stringify(pairSummary.accessibility));
  assert.ok(pairSummary.accessibility.verified.some(p => p.minExact === '240'));
});

test('the parent finds the child\'s target size over the same widths as the expansion, on the child\'s tag', () => {
  const r = placed(pairSummary), e = expanded();
  // (Unknown rows make the status Unknown even with an error; there are none here but the error's.)
  assert.equal(r.status, 'violated', JSON.stringify(r.states[0].report.diagnostics.map(d => d.code)));
  const found = rows(r, 'E_A11Y_TARGET_SIZE');
  assert.ok(found.length && found.every(d => d.box === '<Pair>' && d.via?.[0]?.code === 'E_A11Y_TARGET_SIZE' && d.via[0].file === 'Pair.tsrx'), JSON.stringify(found));
  // (1fr of the parent: the child gets half the viewport; under 240px there, under 480px here.)
  assert.deepEqual(widths(found).map(([a, b]) => [a, b]), [[200, 480]]);
  assert.deepEqual(widths(rows(e, 'E_A11Y_TARGET_SIZE').filter(d => d.range.max > 200)), [[200, 480]]);
});

test('an accessibility Unknown of the child is the parent\'s Unknown, its layout verdicts verified', () => {
  // Without the analysis with block sizing, a button's height is not known: its target size is Unknown at every width.
  const unsized = summarize('Pair', {states: [{html: pair.html, choices: {}}], css: pair.css}, {blocks: false});
  assert.deepEqual(unsized.host.unknown, []);
  assert.ok(unsized.accessibility.unknown.length > 0);
  const r = placed(unsized);
  assert.equal(r.status, 'unknown');
  assert.ok(!rows(r, 'U_LAYOUT_CHILD_HOST').length, JSON.stringify(r.states[0].report.diagnostics.map(d => d.code)));
  assert.ok(rows(r, 'U_A11Y_TARGET_SIZE').every(d => d.box === '<Pair>' && d.via?.length));
  assert.ok(rows(r, 'U_A11Y_TARGET_SIZE').length > 0);
});

test('the children passed are checked for their target size at the width of the slot', () => {
  const frame = summarize('Frame', {states: [{html: `<section class="f">${boundary('slot', 'children', undefined, [], [], 1)}</section>`, choices: {}}], css: '.f{padding:0 10px}'}, {slotted: true});
  const r = analyzeStates({states: [{html: `<main class="p"><div class="side"></div>${boundary('component', 'Frame', undefined, [], [], 3)}<!--isle-children:0-->${pair.html}<!--/isle-children:0--></main>`, choices: {}}], css: pair.css + parentCSS},
    {pageCSS, viewport, accessibility: true, assumeText: true, boxes: {'.side': {minInlineSize: 0}}, summaries: {Frame: frame}});
  const e = analyzeStates({states: [{html: `<main class="p"><div class="side"></div><section class="f">${pair.html}</section></main>`, choices: {}}], css: pair.css + parentCSS + '.f{padding:0 10px}'},
    {pageCSS, viewport, accessibility: true, assumeText: true, boxes: {'.side': {minInlineSize: 0}}});
  assert.notEqual(r.status, 'verified');
  // (The slot is the child's width less 20px: v / 2 - 20 under 240px, below 520px.)
  assert.deepEqual(widths(rows(e, 'E_A11Y_TARGET_SIZE').filter(d => d.range.max > 200)), [[200, 520]]);
  assert.deepEqual(widths(rows(r, 'E_A11Y_TARGET_SIZE')), [[200, 520]]);
});
