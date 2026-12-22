// ADR-0031 stage 2 in veriss-tsrx (value dialect): a child component with a summary is checked by its summary, not
// expanded; where the parent asks for the child's own size (U_LAYOUT_CHILD_SIZE), a child defined in the module is
// expanded instead. Expanding is the reference: what it finds violated or Unknown is never verified by a summary.
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeTsrx} from '../src/index.mjs';
import {inferSummary} from 'veriss/component-summary';

const pageCSS = '*{margin:0}';
const viewport = {min: 0, max: 1200};
const row = `export function Row() @{
  <>
    <div class="row"><div class="a" /><div class="mid"><i /></div><div class="b" /></div>
    <style>
      .row { display: grid; grid-template-columns: 96px minmax(0, 1fr) 96px; gap: 8px; padding: 0 12px; }
      .mid i { display: block; width: 16px; }
    </style>
  </>
}`;
const page = css => `${row}
export default function Page() @{
  <>
    <div class="p"><div class="side" /><Row /></div>
    <style>${css}</style>
  </>
}`;
const summaryOf = source => inferSummary(analyzeTsrx(source, {target: 'isle', component: 'Row', pageCSS, viewport, host: {min: 0, max: 1200}}), {component: 'Row', file: 'page.tsrx', source});
const check = (source, more = {}) => analyzeTsrx(source, {target: 'isle', pageCSS, viewport, sourceLines: true, ...more});
const codes = r => [...new Set([...r.findings.map(f => f.code), ...r.unknowns.map(u => u.code), ...r.states.flatMap(s => s.report.diagnostics.map(d => d.code))])];

const narrow = page('.p { display: grid; grid-template-columns: 100px minmax(0, 1fr); gap: 8px; }');

test('the child\'s summary is used in place of expanding it: too narrow is E_LAYOUT_CHILD_HOST at the tag', () => {
  const summary = summaryOf(narrow);
  assert.deepEqual(summary.host.verified.map(r => r.minExact), ['248']);
  const r = check(narrow, {summaries: {Row: summary}});
  const f = r.findings.find(f => f.code === 'E_LAYOUT_CHILD_HOST');
  assert.ok(f, codes(r).join());
  assert.equal(f.line, 12);
  assert.ok(!codes(r).includes('E_LAYOUT_TRACKS') || r.findings.find(f => f.code === 'E_LAYOUT_TRACKS').box !== '.row', 'the child\'s inside is not in the parent');
  assert.deepEqual(r.dependencies.map(d => d.component), ['Row']);
});

test('summaries never verify what expanding finds violated or Unknown', () => {
  for (const [css, range] of [
    ['.p { display: grid; grid-template-columns: 100px minmax(0, 1fr); gap: 8px; }', viewport],
    ['.p { display: grid; grid-template-columns: 100px minmax(0, 1fr); gap: 8px; }', {min: 356, max: 1200}],
    ['.p { display: grid; grid-template-columns: 100px minmax(0, 1fr); gap: 8px; }', {min: 340, max: 1200}],
    ['.p { display: grid; grid-template-columns: 100px auto; gap: 8px; }', viewport],
    ['.p { display: flex; gap: 8px; } .side { flex: none; width: 100px; }', {min: 356, max: 1200}],
    ['.p { padding: 0 20px; }', {min: 200, max: 1200}],
    ['.p { padding: 0 20px; }', {min: 288, max: 1200}],
  ]) {
    const source = page(css), summary = summaryOf(source);
    const expanded = check(source, {viewport: range}), summarized = check(source, {viewport: range, summaries: {Row: summary}});
    if (expanded.status !== 'verified') assert.notEqual(summarized.status, 'verified', `${css} at ${range.min}: expanded ${expanded.status} (${codes(expanded)})`);
    assert.ok(!codes(summarized).includes('U_TSRX_CHILD_COMPONENT'), css);
  }
  // Verified both ways where the parent always gives 248px or more.
  const source = page('.p { padding: 0 20px; }');
  assert.equal(check(source, {viewport: {min: 288, max: 1200}, summaries: {Row: summaryOf(source)}}).status, 'verified');
});

test('where the parent asks for the child\'s own width, the child defined in the module is expanded', () => {
  const source = page('.p { display: grid; grid-template-columns: 100px auto; gap: 8px; }');
  const r = check(source, {summaries: {Row: summaryOf(source)}});
  assert.ok(!codes(r).includes('U_LAYOUT_CHILD_SIZE'), codes(r).join());
  assert.deepEqual(r.expanded, ['Row']);
});

test('an imported child with a summary is checked by it; without one it stays Unknown', () => {
  const source = `import { Row } from './row.tsrx';
export default function Page() @{
  <>
    <div class="p"><div class="side" /><Row /></div>
    <style>.p { display: grid; grid-template-columns: 100px minmax(0, 1fr); gap: 8px; }</style>
  </>
}`;
  assert.ok(codes(check(source)).includes('U_TSRX_CHILD_COMPONENT'));
  const r = check(source, {viewport: {min: 356, max: 1200}, summaries: {Row: summaryOf(narrow)}});
  assert.equal(r.status, 'verified', codes(r).join());
});

// As in the other adapters, a contract written on a child's tag is the parent's mistake: noshift there declares the
// child's elements, which only the child may (E_SCOPE_CONTRACT); a retired attribute is E_CONTRACT_SYNTAX. A child
// expanded in place is no different: its tag is still the parent's.
test('a contract written on a child\'s tag is reported: noshift is E_SCOPE_CONTRACT, a retired attribute E_CONTRACT_SYNTAX', () => {
  const summary = summaryOf(narrow);
  const tagged = tag => narrow.replace('<Row />', tag);
  const imported = tag => `import { Card } from './card.tsrx';\nexport default function Page() @{\n  <div class="p">${tag}</div>\n}`;
  for (const [label, source, more] of [
    ['summarized', tagged, {summaries: {Row: summary}}],
    ['not analysed here', imported, {}],
    ['expanded', tagged, {}],
  ]) {
    const name = label === 'not analysed here' ? 'Card' : 'Row';
    const noshift = check(source(`<${name} data-veriss="noshift: panel" />`), more);
    assert.ok(codes(noshift).includes('E_SCOPE_CONTRACT'), `${label}: ${codes(noshift)}`);
    const retired = check(source(`<${name} data-noshift="panel" />`), more);
    assert.ok(codes(retired).includes('E_CONTRACT_SYNTAX'), `${label}: ${codes(retired)}`);
    if (label === 'expanded') assert.deepEqual([noshift, retired].map(r => r.findings.find(f => /^E_(SCOPE_CONTRACT|CONTRACT_SYNTAX)$/.test(f.code)).line), [12, 12]);
    // (the control: the plain tag carries neither)
    const plain = check(source(`<${name} />`), more);
    assert.ok(!codes(plain).some(c => ['E_SCOPE_CONTRACT', 'E_CONTRACT_SYNTAX'].includes(c)), `${label}: ${codes(plain)}`);
  }
});
