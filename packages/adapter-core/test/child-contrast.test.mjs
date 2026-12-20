// ADR-0031, a child's contrast: the child's own check measures its text against what lay behind its root where its
// summary was made (the body, the html) and the color its root inherited there. The summary records that (root.paint),
// and a parent that puts the child's tag over another background, or gives it another color, is U_A11Y_CHILD, unless
// the child paints an opaque background and sets its color itself. The reference is the same markup expanded.
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeStates, boundary} from '../src/index.mjs';
import {inferSummary} from 'veriss/component-summary';

const pageCSS = '*{margin:0}';
const options = {pageCSS, accessibility: true, assumeText: true, defaultColors: true};
const summarize = (name, component) => inferSummary(analyzeStates(component, {...options, host: {min: 0, max: 1200}}), {component: name, css: pageCSS + component.css});
const viewport = {min: 320, max: 1200};
// Label: dark text, no background of its own. Plain: no color and no background. Boxed: its own white background and
// dark text.
const children = {
  label: {html: '<p class="t">Hello</p>', css: '.t{color:#333}'},
  plain: {html: '<p class="t">Hello</p>', css: ''},
  boxed: {html: '<p class="t">Hello</p>', css: '.t{color:#333;background:#fff}'},
};
const summaries = Object.fromEntries(Object.entries(children).map(([k, c]) => [k, summarize('Child', {states: [{html: c.html, choices: {}}], css: c.css})]));
const placed = (kind, css) => analyzeStates({states: [{html: `<main class="p">${boundary('component', 'Child', undefined, [], [], 1)}</main>`, choices: {}}], css},
  {...options, viewport, summaries: {Child: summaries[kind]}});
const expanded = (kind, css) => analyzeStates({states: [{html: `<main class="p">${children[kind].html}</main>`, choices: {}}], css: children[kind].css + css}, {...options, viewport});
const codes = r => r.states.flatMap(s => s.report.diagnostics.map(d => d.code));

test('the summary records the background behind the root and the color it inherits; none for a child that sets both itself', () => {
  assert.ok(summaries.label.root.paint && !summaries.label.root.paint.independent, JSON.stringify(summaries.label.root.paint));
  assert.equal(summaries.boxed.root.paint.independent, true);
});

test('a dark background under a child with dark text and no background is not verified', () => {
  const css = '.p{background:#111}';
  assert.equal(expanded('label', css).status, 'violated');
  const r = placed('label', css);
  assert.notEqual(r.status, 'verified');
  assert.ok(codes(r).includes('U_A11Y_CHILD'), JSON.stringify(codes(r)));
});

test('a light color the parent gives a child that sets none is not verified', () => {
  const css = '.p{color:#eee}';
  assert.equal(expanded('plain', css).status, 'violated');
  const r = placed('plain', css);
  assert.notEqual(r.status, 'verified');
  assert.ok(codes(r).includes('U_A11Y_CHILD'), JSON.stringify(codes(r)));
});

test('control: a child with its own opaque background and color is judged the same over any background', () => {
  for (const css of ['', '.p{background:#111}', '.p{background:#111;color:#eee}']) {
    assert.equal(expanded('boxed', css).status, 'verified', css);
    assert.equal(placed('boxed', css).status, 'verified', `${css}: ${JSON.stringify(codes(placed('boxed', css)))}`);
  }
  // And a parent that changes nothing behind the child verifies the others.
  assert.equal(placed('label', '').status, 'verified', JSON.stringify(codes(placed('label', ''))));
});

test('summaries never verify a parent whose expansion has a contrast violation or Unknown', () => {
  let compared = 0;
  for (const kind of Object.keys(children)) for (const css of ['', '.p{background:#111}', '.p{color:#eee}', '.p{background:#777}', '.p{background:rgba(0,0,0,.8)}',
    '.p{opacity:.5}', '.p{background:#fff}', '.p{background:#111;color:#eee}', '.p{background-image:linear-gradient(#000,#000)}']) {
    const e = expanded(kind, css), r = placed(kind, css);
    const contrast = codes(e).filter(c => /CONTRAST/.test(c));
    if (contrast.length) { compared++; assert.notEqual(r.status, 'verified', `${kind} ${css}: expanded ${contrast}`); }
  }
  assert.ok(compared >= 8, `${compared} compared`);
});

test('the children passed are judged against the background and color of the slot', () => {
  const frameCSS = '.f{background:#111;color:#eee}';
  const frame = summarize('Frame', {states: [{html: `<section class="f">${boundary('slot', 'children', undefined, [], [], 1)}</section>`, choices: {}}], css: frameCSS});
  const plainFrame = summarize('Frame', {states: [{html: `<section class="f">${boundary('slot', 'children', undefined, [], [], 1)}</section>`, choices: {}}], css: ''});
  const run = (summary, css) => analyzeStates({states: [{html: `<main class="p">${boundary('component', 'Frame', undefined, [], [], 1)}<!--isle-children:0-->${children.label.html}<!--/isle-children:0--></main>`, choices: {}}], css: children.label.css},
    {...options, viewport: {...viewport, height: {min: 480, max: 900}}, summaries: {Frame: summary}});
  const e = expanded('label', '').status, dark = analyzeStates({states: [{html: `<main class="p"><section class="f">${children.label.html}</section></main>`, choices: {}}], css: children.label.css + frameCSS}, {...options, viewport});
  assert.equal(e, 'verified');
  assert.equal(dark.status, 'violated');
  const r = run(frame);
  assert.notEqual(r.status, 'verified');
  assert.ok(codes(r).includes('U_A11Y_CHILD'), JSON.stringify(codes(r)));
  // Control: a frame that paints nothing passes the children's own judgement through.
  assert.ok(!codes(run(plainFrame)).includes('U_A11Y_CHILD'), JSON.stringify(codes(run(plainFrame))));
});
