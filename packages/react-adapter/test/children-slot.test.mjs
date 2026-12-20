// ADR-0031 stage 3: {children} / {props.children} is where the caller's markup goes, a slot with no size of its own
// (not placeholder text): the component is judged on its own boxes and states, as an OBLIGATION, the width the
// children get; where that width depends on them it is U_LAYOUT_SLOT_SIZE.
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeReact} from '../src/index.mjs';

const pageCSS = '*{margin:0}';
const frame = (body, read = '{children}', param = '{ children }') => `export function Frame(${param}) {
  return (
    <section className="frame">
      <div className="body">${read}</div>
    </section>
  );
}`;
const run = (source, css) => analyzeReact(source, {component: 'Frame', css, pageCSS, viewport: {min: 320, max: 1200}, sourceLines: true});
const codes = r => [...new Set([...r.findings.map(f => f.code), ...r.unknowns.map(u => u.code), ...r.states.flatMap(s => s.report.diagnostics.map(d => d.code))])];

test('{children} in a block is an OBLIGATION, and the frame is verified on its own boxes', () => {
  for (const [read, param] of [['{children}', '{ children }'], ['{props.children}', 'props']]) {
    const r = run(frame('', read, param), '.body { padding: 0 8px; }');
    assert.equal(r.status, 'verified', `${read}: ${codes(r)}`);
    const o = r.findings.find(f => f.code === 'OBLIGATION');
    assert.ok(o, `${read}: ${codes(r)}`);
    assert.equal(o.line, 4);
  }
});

test('{children} whose width depends on what is passed is U_LAYOUT_SLOT_SIZE, never verified', () => {
  for (const css of ['.body { display: grid; }', '.body { display: inline-block; }', '.body { display: flex; }']) {
    const r = run(frame(), css);
    assert.notEqual(r.status, 'verified', css);
    assert.ok(codes(r).includes('U_LAYOUT_SLOT_SIZE'), `${css}: ${codes(r)}`);
  }
});
