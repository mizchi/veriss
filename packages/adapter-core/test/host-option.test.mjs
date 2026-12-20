// The host option places the component root at an allocated width of [min, max] in place of the viewport, as an
// authored `host: fill <min>px <max>px` does, without writing it in the source (ADR-0031: a summary is inferred over the
// widths a parent may allocate). The result carries the host, which inferSummary reads.
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeStates} from '../src/index.mjs';
import {inferSummary} from 'veriss/component-summary';

const pageCSS = '*{box-sizing:border-box;margin:0}';
const viewport = {min: 320, max: 800, height: {min: 600, max: 900}};
const css = '.card{display:grid;grid-template-columns:minmax(0,1fr);padding:0}.media{width:360px;height:40px}';
const card = attrs => `<div class="card"${attrs}><div class="media"></div></div>`;
const run = (html, extra = {}, more = '') => analyzeStates({states: [{html, choices: {}}], css: css + more}, {pageCSS, viewport, ...extra});
const interval = r => `${r.minInclusive ? '[' : '('}${r.minExact}, ${r.maxExact}${r.maxInclusive ? ']' : ')'}`;

test('the host option is the authored host: fill <min>px <max>px, and the result says so', () => {
  assert.equal(run(card(''), {host: {min: 360, max: 400}}).status, 'verified');
  assert.equal(run(card(''), {host: {min: 280, max: 400}}).status, 'violated');
  const r = run(card(''), {host: {min: 280, max: 400}});
  assert.deepEqual(r.host, {mode: 'fill', min: 280, max: 400});
  assert.equal(run(card(' data-veriss="host: fill 280px 400px"')).host.min, 280);
});

test('a host option the source contradicts is a conflict; one on viewport-dependent CSS is Unknown', () => {
  const conflict = run(card(' data-veriss="host: fit"'), {host: {min: 280, max: 400}});
  assert.ok(conflict.findings.some(f => f.code === 'E_CONTRACT_CONFLICT'), JSON.stringify(conflict.findings.map(f => f.code)));
  const media = run(card(''), {host: {min: 280, max: 400}}, '@media (min-width: 600px){.card{padding:8px}}');
  assert.equal(media.status, 'unknown');
  assert.ok(media.unknowns.some(u => u.code === 'U_LAYOUT_HOST'));
  assert.throws(() => run(card(''), {host: {min: 400, max: 300}}), TypeError);
});

test('inferSummary reads an adapter result placed by the host option', () => {
  const summary = inferSummary(run(card(''), {host: {min: 0, max: 1200}}), {component: 'Card'});
  assert.deepEqual(summary.host.verified.map(interval), ['[360, 1200]']);
  assert.deepEqual(summary.host.violated.map(r => `${interval(r)} ${r.reason.code}`), ['[0, 360) E_LAYOUT_ITEM_SIZE']);
  assert.deepEqual({display: summary.root.display, fills: summary.root.fills}, {display: 'grid', fills: true});
});

test('a host with no viewport option is analysed over the host range', () => {
  const r = analyzeStates({ states: [{ html: '<div class="row"></div>', choices: {} }], css: '.row{width:300px}' }, { pageCSS: '*{margin:0}', host: { min: 0, max: 1200 } });
  assert.equal(r.status, 'violated', JSON.stringify(r.states[0].report.diagnostics));
});
