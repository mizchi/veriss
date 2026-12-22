// ADR-0031 stage 5: named slots (Vue's <slot name>, Svelte's snippets). A slot boundary has a name; the summary keeps
// each slot by its name (slots[].name, 'children' for the default one), and the markup a parent passes to each name
// (<!--isle-children:K slot=NAME-->…<!--/isle-children:K-->) is checked at the width of the slot of that name.
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeStates, boundary} from '../src/index.mjs';
import {inferSummary} from 'veriss/component-summary';

const pageCSS = '*{margin:0}';
// The header slot gets the full width less 8px a side; the body slot 100px less (padding 0 50px).
const frameCSS = '.h{padding:0 8px}.b{padding:0 50px}';
const frameHTML = `<section class="frame"><div class="h">${boundary('slot', 'header', undefined, [], [], 3)}</div><div class="b">${boundary('slot', 'children', undefined, [], [], 4)}</div></section>`;
const summary = inferSummary(analyzeStates({states: [{html: frameHTML, choices: {}}], css: frameCSS}, {pageCSS, viewport: {min: 0, max: 1200}, host: {min: 0, max: 1200}}), {component: 'Frame', file: 'Frame.vue'});
const passed = blocks => blocks.map(([name, html], i) => `<!--isle-children:${i}${name === 'children' ? '' : ` slot=${name}`}-->${html}<!--/isle-children:${i}-->`).join('');
const parent = (blocks, viewport = {min: 100, max: 1200}) => analyzeStates({
  states: [{html: `<main>${boundary('component', 'Frame', undefined, [], [], 9)}${passed(blocks)}</main>`, choices: {}}], css: '.w{width:300px}'},
  {pageCSS, viewport, summaries: {Frame: summary}});
const errors = r => r.states.flatMap(s => s.report.diagnostics.filter(d => d.severity === 'error').map(d => [d.code, d.range.maxExact]));

test('the summary keeps each slot by its name', () => {
  assert.deepEqual(summary.slots.map(s => s.name).sort(), ['children', 'header']);
});

test('the markup passed to a named slot is checked at the width of that slot, and the default at its own', () => {
  // header: v - 16 < 300 below 316px; children: v - 100 < 300 below 400px
  assert.deepEqual(errors(parent([['header', '<div class="w" data-veriss-src-line="10"></div>']])).map(e => e[1]), ['316']);
  assert.deepEqual(errors(parent([['children', '<div class="w" data-veriss-src-line="10"></div>']])).map(e => e[1]), ['400']);
  const both = parent([['header', '<p data-veriss-src-line="10">a</p>'], ['children', '<div class="w" data-veriss-src-line="11"></div>']]);
  assert.deepEqual(errors(both).map(e => e[1]), ['400']);
});

test('markup passed to a slot the child does not render by that name is Unknown', () => {
  const r = parent([['footer', '<div class="w"></div>']]);
  assert.notEqual(r.status, 'verified');
  assert.ok(r.states.flatMap(s => s.report.diagnostics).some(d => d.code === 'U_LAYOUT_SLOT_SIZE'), JSON.stringify(r.states.flatMap(s => s.report.diagnostics.map(d => d.code))));
});

test('a finding on a named slot in the component\'s own report names that slot', () => {
  // The header slot in a flex container: each child passed would be an item of its own (U_LAYOUT_SLOT_SIZE).
  const r = analyzeStates({states: [{html: frameHTML, choices: {}}], css: `${frameCSS}.h{display:flex}`}, {pageCSS, viewport: {min: 0, max: 1200}});
  const rows = r.states.flatMap(s => s.report.diagnostics).filter(d => d.code === 'U_LAYOUT_SLOT_SIZE');
  assert.ok(rows.length > 0);
  assert.deepEqual([...new Set(rows.map(d => d.slot))], ['header'], JSON.stringify(rows));
});
