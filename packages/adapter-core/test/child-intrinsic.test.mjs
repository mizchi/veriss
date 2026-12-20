// ADR-0031, the child's own width: a summary gives the root's min-content and max-content widths (inferSummary's
// intrinsic, read from analyses with the root in a min-content or max-content grid column), and the parent's layouts
// that ask for them (an auto track, a grid's implicit column, a content-sized flex item, shrink-to-fit) are checked.
// The reference is the same markup expanded in the parent.
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeStates, boundary} from '../src/index.mjs';
import {inferSummary} from 'veriss/component-summary';

const pageCSS = '*{margin:0}';
const summarize = (name, component, boxes = {}) => inferSummary(analyzeStates(component, {pageCSS, boxes, host: {min: 0, max: 1200}}), {component: name, css: pageCSS + component.css,
  intrinsic: {min: analyzeStates(component, {pageCSS, boxes, host: {min: 0, max: 1200}, intrinsic: 'min-content'}), max: analyzeStates(component, {pageCSS, boxes, host: {min: 0, max: 1200}, intrinsic: 'max-content'})}});
// Row: two 50px boxes with an 8px gap and 4px of padding on each side: 116px, at its narrowest and widest.
const row = {html: '<div class="r"><i class="a"></i><i class="b"></i></div>', css: '.r{display:flex;gap:8px;padding:0 4px}.a,.b{display:block;width:50px;flex:none}'};
const rowSummary = summarize('Row', {states: [{html: row.html, choices: {}}], css: row.css});
const viewport = {min: 100, max: 1200};
const boxes = {'.side': {minInlineSize: 0, maxInlineSize: 0}};
const summarized = (css, summary = rowSummary, at = viewport) => analyzeStates({states: [{html: `<div class="p"><div class="side"></div>${boundary('component', 'Row', undefined, [], [], 3)}</div>`, choices: {}}], css},
  {pageCSS, viewport: at, boxes, summaries: {Row: summary}});
const expanded = (css, at = viewport) => analyzeStates({states: [{html: `<div class="p"><div class="side"></div>${row.html}</div>`, choices: {}}], css: row.css + css}, {pageCSS, viewport: at, boxes});
const codes = r => [...r.findings.map(f => f.code), ...r.states.flatMap(s => s.report.diagnostics.map(d => d.code))];

test('the root\'s min-content and max-content widths are in the summary', () => {
  assert.deepEqual(rowSummary.root.intrinsic, {min: '116', max: '116', children: false});
});

test('an auto track sized by the child is checked: its width is the child\'s, and too narrow a page overflows', () => {
  const css = '.p{display:grid;grid-template-columns:minmax(0,1fr) auto}';
  const r = summarized(css), e = expanded(css);
  assert.ok(!codes(r).includes('U_LAYOUT_CHILD_SIZE'), JSON.stringify(codes(r)));
  assert.equal(r.status, e.status);
  assert.equal(r.status, 'violated'); // below 116px
  const column = r.states[0].report.sizes.filter(s => s.box.includes('__child0') && s.range.min >= 116).map(s => s.inlineSize.constant);
  assert.deepEqual([...new Set(column)], ['116']);
});

test('summaries never verify what the expansion finds violated or Unknown', () => {
  let decided = 0, verified = 0;
  for (const at of [viewport, {min: 200, max: 1200}]) for (const css of ['.p{display:grid;grid-template-columns:minmax(0,1fr) auto}', '.p{display:grid;grid-template-columns:auto minmax(0,1fr)}', '.p{display:grid;gap:8px}', '.p{display:grid;grid-template-columns:auto auto}',
    '.p{display:flex}.p>*{flex:none}', '.p{display:flex}', '.p{display:grid;grid-template-columns:fit-content(80px) 1fr}', '.p{display:inline-block}', '.p{display:grid;grid-template-columns:min-content max-content}']) {
    const r = summarized(css, rowSummary, at), e = expanded(css, at);
    if (e.status !== 'verified') assert.notEqual(r.status, 'verified', `${css} at ${at.min}px: expanded ${e.status}`);
    if (!codes(r).includes('U_LAYOUT_CHILD_SIZE')) decided++;
    if (r.status === 'verified') verified++;
  }
  assert.ok(decided >= 8 && verified >= 3, `${decided} decided, ${verified} verified`);
});

test('control: without its min-content and max-content, or with children passed that change them, the child\'s width is Unknown', () => {
  const widthsOnly = inferSummary(analyzeStates({states: [{html: row.html, choices: {}}], css: row.css}, {pageCSS, host: {min: 0, max: 1200}}), {component: 'Row', css: pageCSS + row.css});
  assert.equal(widthsOnly.root.intrinsic, null);
  assert.ok(codes(summarized('.p{display:grid;grid-template-columns:minmax(0,1fr) auto}', widthsOnly)).includes('U_LAYOUT_CHILD_SIZE'));
  // A frame that renders its children: its own widths are for no children.
  const frameHTML = `<section class="f">${boundary('slot', 'children', undefined, [], [], 1)}</section>`;
  const frame = summarize('Row', {states: [{html: frameHTML, choices: {}}], css: '.f{padding:0 8px}'});
  assert.deepEqual(frame.root.intrinsic, {min: '16', max: '16', children: true});
  const passed = analyzeStates({states: [{html: `<div class="p"><div class="side"></div>${boundary('component', 'Row', undefined, [], [], 3)}<!--isle-children:0--><i class="k"></i><!--/isle-children:0--></div>`, choices: {}}], css: '.p{display:grid;grid-template-columns:minmax(0,1fr) auto}.k{display:block;width:40px}'},
    {pageCSS, viewport, boxes, summaries: {Row: frame}});
  assert.ok(codes(passed).includes('U_LAYOUT_CHILD_SIZE'), JSON.stringify(codes(passed)));
});

test('a root\'s margins count in its width: the page overflows below the same width as the expansion', () => {
  const margined = {html: '<div class="r"><i class="a"></i><i class="b"></i></div>', css: '.r{display:flex;gap:8px;margin:0 6px}.a,.b{display:block;width:50px;flex:none}'};
  const summary = summarize('Row', {states: [{html: margined.html, choices: {}}], css: margined.css});
  assert.deepEqual(summary.root.intrinsic, {min: '120', max: '120', children: false});
  const css = '.p{display:grid;grid-template-columns:minmax(0,1fr) auto}';
  const r = analyzeStates({states: [{html: `<div class="p"><div class="side"></div>${boundary('component', 'Row', undefined, [], [], 3)}</div>`, choices: {}}], css}, {pageCSS, viewport, boxes, summaries: {Row: summary}});
  const e = analyzeStates({states: [{html: `<div class="p"><div class="side"></div>${margined.html}</div>`, choices: {}}], css: margined.css + css}, {pageCSS, viewport, boxes});
  const below = x => Math.max(...x.states[0].report.diagnostics.filter(d => d.severity === 'error').map(d => d.range.max));
  // (A root with margins does not fill its tag's width, so the rest is Unknown: the overflow is still found.)
  assert.notEqual(r.status, 'verified');
  assert.equal(e.status, 'violated');
  assert.equal(below(r), below(e));
  assert.equal(below(r), 120);
});
