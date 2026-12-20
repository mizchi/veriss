// ADR-0031 stage 3 in veriss-tsrx (value dialect): {children} is a slot (a box with no size, not placeholder text), and
// the markup a parent passes to a child with a summary is checked at the width of the child's slot, in the parent.
// The reference is the same markup written inline (the child's markup with the children in the slot): what that finds
// violated or Unknown is never verified through the summary.
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeTsrx} from '../src/index.mjs';
import {inferSummary} from 'veriss/component-summary';

const pageCSS = '*{margin:0}';
const viewport = {min: 0, max: 1200};
const frameCSS = (body = '') => `.body { padding: 0 8px; }${body}`;
const frame = (body = '') => `export function Frame({ children }) @{
  <>
    <section class="frame">
      <div class="body">{children}</div>
    </section>
    <style>${frameCSS(body)}</style>
  </>
}`;
const codes = r => [...new Set([...r.findings.map(f => f.code), ...r.unknowns.map(u => u.code), ...r.states.flatMap(s => s.report.diagnostics.map(d => d.code))])];
const summaryOf = (source, component = 'Frame') => inferSummary(analyzeTsrx(source, {target: 'isle', component, pageCSS, viewport, host: {min: 0, max: 1200}}), {component, file: 'Frame.tsrx', source});

test('on its own, {children} is a slot: the frame is verified with an OBLIGATION, or U_LAYOUT_SLOT_SIZE where its width depends on them', () => {
  const r = analyzeTsrx(frame(), {target: 'isle', pageCSS, viewport: {min: 320, max: 1200}, sourceLines: true});
  assert.equal(r.status, 'verified', codes(r).join());
  const o = r.findings.find(f => f.code === 'OBLIGATION');
  assert.ok(o, codes(r).join());
  assert.equal(o.line, 4);
  assert.ok(!r.coverage.assumptions.some(a => /placeholder text/.test(a)), r.coverage.assumptions.join('\n'));
  const grid = analyzeTsrx(frame('.body { display: grid; }'), {target: 'isle', pageCSS, viewport: {min: 320, max: 1200}});
  assert.equal(grid.status, 'unknown');
  assert.ok(codes(grid).includes('U_LAYOUT_SLOT_SIZE'), codes(grid).join());
  assert.equal(summaryOf(frame()).slots[0]?.sizedByContent, false);
});

// A parent that passes children: through the summary, and the same written inline.
const parent = (content, css) => `export default function Page() @{
  <>
    <main class="p">
      <Frame>
        ${content}
      </Frame>
    </main>
    <style>${css}</style>
  </>
}`;
const inline = (content, css, body = '') => `export default function Page() @{
  <>
    <main class="p">
      <section class="frame">
        <div class="body">${content}</div>
      </section>
    </main>
    <style>${css}${frameCSS(body)}</style>
  </>
}`;
const check = (source, more = {}) => analyzeTsrx(source, {target: 'isle', pageCSS, viewport, sourceLines: true, ...more});

test('children that do not fit the slot are E_LAYOUT_ITEM_SIZE on their own line, with the slot in via', () => {
  const summary = summaryOf(frame());
  const r = check(parent('<div class="row" />', '.row { width: 300px; }'), {summaries: {Frame: summary}, viewport: {min: 100, max: 1200}});
  assert.equal(r.status, 'violated', codes(r).join());
  const f = r.findings.find(f => f.severity === 'error');
  assert.equal(f.line, 5);
  assert.equal(f.via[0].slot.component, 'Frame');
  assert.equal(f.range.maxExact, '316');
  assert.ok(!codes(r).includes('U_TSRX_CHILD_COMPONENT'), codes(r).join());
  assert.equal(check(parent('<div class="row" />', '.row { width: 300px; }'), {summaries: {Frame: summary}, viewport: {min: 316, max: 1200}}).status, 'verified');
});

test('the children are checked in each of the parent\'s states', () => {
  const source = `import { track } from 'isle';
export default function Page() @{
  let wide = track(false);
  <>
    <main class="p">
      <Frame>
        <div class={wide.value ? 'row wide' : 'row'} />
      </Frame>
    </main>
    <style>.row { width: 100px; } .wide { width: 600px; }</style>
  </>
}`;
  const r = check(source, {summaries: {Frame: summaryOf(frame())}, viewport: {min: 320, max: 1200}});
  assert.equal(r.status, 'violated', codes(r).join());
  const f = r.findings.find(f => f.severity === 'error');
  assert.equal(f.states.length, 1, JSON.stringify(f.states));
});

test('summaries never verify what the same markup written inline finds violated or Unknown', () => {
  const cases = [
    ['<div class="row" />', '.row { width: 300px; }', '', {min: 100, max: 1200}],
    ['<div class="row" />', '.row { width: 300px; }', '', {min: 316, max: 1200}],
    ['<div class="row" />', '.row { width: 300px; }', '', {min: 315, max: 1200}],
    ['<div class="row" />', '.row { width: 300px; } .p { padding: 0 20px; }', '', {min: 356, max: 1200}],
    ['<div class="row" />', '.row { width: 300px; } .p { padding: 0 20px; }', '', {min: 355, max: 1200}],
    ['<div class="row"><i /><b /></div>', '.row { display: grid; grid-template-columns: 100px 100px; gap: 8px; } i, b { display: block; }', '', {min: 200, max: 1200}],
    ['<div class="row"><i /><b /></div>', '.row { display: grid; grid-template-columns: 100px 100px; gap: 8px; } i, b { display: block; }', '', {min: 224, max: 1200}],
    ['<div class="row" />', '.row { width: 60px; }', '.body { display: grid; }', {min: 320, max: 1200}],
    ['<div class="row" />', '.row { width: 60px; }', '.body { display: inline-block; }', {min: 320, max: 1200}],
    ['<div class="row" />', '.row { width: 600px; }', '.body { display: flex; }', {min: 320, max: 1200}],
  ];
  let verified = 0;
  for (const [content, css, body, range] of cases) {
    const summary = summaryOf(frame(body));
    const expanded = check(inline(content, css, body), {viewport: range}), summarized = check(parent(content, css), {viewport: range, summaries: {Frame: summary}});
    if (expanded.status !== 'verified') assert.notEqual(summarized.status, 'verified', `${css} ${body} at ${range.min}: inline ${expanded.status} (${codes(expanded)})`);
    if (summarized.status === 'verified') verified++;
  }
  assert.ok(verified >= 3, `the summary verifies where the children fit (${verified})`);
});

test('a child Unknown at every width (its children in a grid) is Unknown in the parent for its own reason', () => {
  const r = check(parent('<div class="row" />', '.row { width: 60px; }'), {viewport: {min: 320, max: 1200}, summaries: {Frame: summaryOf(frame('.body { display: grid; }'))}});
  const u = r.states[0].report.diagnostics.find(d => d.code === 'U_LAYOUT_CHILD_HOST');
  assert.ok(u, codes(r).join());
  assert.equal(u.via[0].code, 'U_LAYOUT_SLOT_SIZE');
});

test('a slot in a component whose analysis stops short of its sizes is still a slot, sized by its content', () => {
  const toggle = `export function Toggle({ children }) @{
  <>
    <div class="controls"><p class="state">x</p>{children}</div>
    <style>.controls { display: grid; gap: 8px; }</style>
  </>
}`;
  const summary = summaryOf(toggle, 'Toggle');
  assert.deepEqual(summary.slots.map(s => s.sizedByContent), [true]);
  const r = check(parent('<div class="row" />', '.row { width: 60px; }').replaceAll('Frame', 'Toggle'), {viewport: {min: 320, max: 1200}, summaries: {Toggle: summary}});
  assert.equal(r.status, 'unknown');
  assert.ok(r.states[0].report.diagnostics.some(d => d.code === 'U_LAYOUT_SLOT_SIZE' && /depends on what is passed/.test(d.message)), codes(r).join());
});
