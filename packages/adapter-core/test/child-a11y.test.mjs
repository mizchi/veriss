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

test('a parent that covers the child\'s tag is Unknown where the expansion finds the child\'s buttons covered; a parent that does not is verified', () => {
  const wide = {html: pair.html, css: '.w{display:flex}.b{display:block;width:40px;flex:none;padding:0;border:0;overflow:hidden}'};
  const summary = summarize('Pair', {states: [{html: wide.html, choices: {}}], css: wide.css});
  const run = (css, child) => analyzeStates({states: [{html: `<header class="h"></header><main class="p">${child}</main>`, choices: {}}], css},
    {pageCSS, viewport, accessibility: true, assumeText: true, summaries: {Pair: summary}});
  for (const css of ['.h{position:fixed;top:0;left:0;right:0;height:50px;background:#fff}', '.h{position:absolute;top:0;left:0;right:0;height:50px;background:#fff;z-index:1}']) {
    const e = run(wide.css + css, wide.html), r = run(css, boundary('component', 'Pair', undefined, [], [], 3));
    assert.equal(e.status, 'violated', css);
    assert.equal(r.status, 'unknown', `${css}: ${JSON.stringify(r.states[0].report.diagnostics.map(d => d.code))}`);
    assert.ok(rows(r, 'U_A11Y_CHILD').length > 0);
  }
  // Control: the header in the flow, above the child.
  const css = '.h{height:50px;background:#fff}';
  assert.equal(run(wide.css + css, wide.html).status, 'verified');
  assert.equal(run(css, boundary('component', 'Pair', undefined, [], [], 3)).status, 'verified');
});

test('a component that covers its children is Unknown for them, where the expansion finds them covered', () => {
  const css = '.f{position:relative}.cover{position:absolute;top:0;left:0;right:0;bottom:0;background:#fff}';
  const covering = summarize('Frame', {states: [{html: `<section class="f">${boundary('slot', 'children', undefined, [], [], 1)}<div class="cover"></div></section>`, choices: {}}], css}, {slotted: true});
  assert.ok(covering.accessibility.unknown.some(p => p.reason.code === 'U_A11Y_CHILD'), JSON.stringify(covering.accessibility));
  assert.ok(!covering.host.unknown.some(p => /^[EU]_A11Y_/.test(p.reason.code)), JSON.stringify(covering.host));
  const e = analyzeStates({states: [{html: `<main class="p"><div class="side"></div><section class="f">${pair.html}<div class="cover"></div></section></main>`, choices: {}}], css: pair.css + parentCSS + css},
    {pageCSS, viewport, accessibility: true, assumeText: true, boxes: {'.side': {minInlineSize: 0}}});
  assert.equal(e.status, 'violated');
  const r = analyzeStates({states: [{html: `<main class="p"><div class="side"></div>${boundary('component', 'Frame', undefined, [], [], 3)}<!--isle-children:0-->${pair.html}<!--/isle-children:0--></main>`, choices: {}}], css: pair.css + parentCSS},
    {pageCSS, viewport, accessibility: true, assumeText: true, boxes: {'.side': {minInlineSize: 0}}, summaries: {Frame: covering}});
  assert.notEqual(r.status, 'verified');
});

test('summaries never verify a parent whose expansion has an accessibility violation or Unknown', () => {
  let compared = 0;
  for (const css of [parentCSS, '.p{display:flex}.side{flex:1}', '.p{width:150px;overflow:hidden}', '.p{height:10px;overflow:hidden}', '.p{display:grid;grid-template-columns:minmax(0,1fr) 30px}',
    '.h{position:fixed;top:0;left:0;right:0;height:50px;background:#fff}', '.p{position:relative}.h{position:absolute;top:0;left:0;width:100%;height:100%;background:#fff}', '.p{padding-top:60px}.h{position:sticky;top:0;height:50px;background:#fff}', '']) {
    const html = child => `<main class="p"><header class="h"></header><div class="side"></div>${child}</main>`;
    const e = analyzeStates({states: [{html: html(pair.html), choices: {}}], css: pair.css + css}, {pageCSS, viewport, accessibility: true, assumeText: true, boxes: {'.side': {minInlineSize: 0}}});
    const r = analyzeStates({states: [{html: html(boundary('component', 'Pair', undefined, [], [], 3)), choices: {}}], css}, {pageCSS, viewport, accessibility: true, assumeText: true, boxes: {'.side': {minInlineSize: 0}}, summaries: {Pair: pairSummary}});
    const a11y = x => x.states[0].report.diagnostics.filter(d => /A11Y/.test(d.code) && ['error', 'unknown'].includes(d.severity));
    if (a11y(e).length) { compared++; assert.notEqual(r.status, 'verified', `${css}: expanded ${JSON.stringify(a11y(e).map(d => d.code))}`); }
  }
  assert.ok(compared >= 5, `${compared} compared`);
});

test('a child whose analysis sized no box is Unknown in the host column for a layout reason, not for an accessibility one', () => {
  const r = analyzeStates({states: [{html: '<a href="x">Hi</a>', choices: {}}], css: ''}, {pageCSS: '*{margin:0}', host: {min: 0, max: 1280}, viewport: {min: 0, max: 1280}, assumeText: true, accessibility: true, defaultColors: true});
  const s = inferSummary(r, {component: 'Link', css: r.analyzedCSS});
  assert.ok(s.host.unknown.length, JSON.stringify(s.host));
  for (const p of s.host.unknown) assert.doesNotMatch(p.reason.code, /A11Y/, JSON.stringify(p.reason));
});
