import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';
import {paintProperties} from '../src/layout/css.mjs';

// :hover rules that change layout: each hovered layout is compared with the base one; a moved start position is a
// layout shift (Chromium counts it, hadRecentInput false).
const viewport = {min: 320, max: 960, height: {min: 240, max: 720}};
const html = '<main class="page"><div class="card"><div class="inner"></div></div><div class="below"></div></main>';
const base = '*{box-sizing:border-box}.page{display:grid;grid-template-columns:minmax(0,1fr);padding:8px;row-gap:8px}.card{display:grid;grid-template-columns:minmax(0,1fr);height:100px;padding:10px}.inner{height:20px}.below{height:40px}';
const run = (css, options = {}) => analyzeHTML(html, {name: 'Page', viewport, css: base + css, ...options});
const shifts = report => report.diagnostics.filter(d => d.code === 'E_LAYOUT_HOVER_SHIFT');

test(':hover that changes layout reports the boxes it moves', () => {
  const [taller] = shifts(run('.card:hover{height:120px}'));
  assert.deepEqual([taller.box, taller.hovered, taller.field, taller.delta], ['.below', '.card', 'blockStart', '20']);
  const padded = shifts(run('.card:hover{padding:14px}'));
  assert.deepEqual(padded.map(d => [d.box, d.field, d.delta]), [['.inner', 'inlineStart', '4']]);
  // A size change that moves no start position is not a shift: the last box grows, or narrows from its start.
  for (const css of ['.below:hover{height:60px}', '.below:hover{width:50%}', '.card:hover{background:#eee}']) assert.equal(run(css).status, 'verified', css);
  // A transform on hover moves only the painted box (integrity/accessibility model it).
  assert.equal(run('.card:hover{transform:translateY(-4px)}', {integrity: true}).status, 'verified');
});

test('a hovered layout that only moves in part of the viewport range is found there', () => {
  // The card grows only from 600px: the shift is reported in that region.
  const [wide] = shifts(run('@media (min-width: 600px){.card:hover{height:110px}}'));
  assert.equal(wide.box, '.below');
  assert.ok(wide.range.min >= 600, JSON.stringify(wide.range));
  assert.equal(run('@media (min-width: 2000px){.card:hover{height:110px}}').status, 'verified');
});

test('a hover shift carries an upper bound of its Layout Instability score', () => {
  const at = {min: 800, max: 800, height: {min: 600, max: 600}};
  const [taller] = analyzeHTML(html, {name: 'Page', viewport: at, css: base + '.card:hover{height:120px}'}).diagnostics.filter(d => d.code === 'E_LAYOUT_HOVER_SHIFT');
  // .below (784 × 40 at y 116) moves 20px down: impact 784 × 60 / (800 × 600), distance 20 / 800 (Chromium: 0.00245).
  assert.ok(Math.abs(taller.scoreBound - (784 * 60 / 480000) * (20 / 800)) < 1e-12, String(taller.scoreBound));
  // Without a viewport height there is no viewport area: no bound.
  assert.equal(shifts(analyzeHTML(html, {name: 'Page', viewport: {min: 320, max: 960}, css: base + '.card:hover{height:120px}'}))[0]?.scoreBound, undefined);
});

test('a :hover rule with the state before :not() shifts where :not() lets it apply', () => {
  assert.deepEqual(shifts(run('.card:hover:not([data-static]){height:120px}')).map(d => d.box), ['.below']);
  assert.equal(run('.card:hover:not(.card){height:120px}').status, 'verified');
});

test(':hover that changes containment or an intrinsic size changes layout', () => {
  // container-type: size sizes .card's content as contain-intrinsic-size: a hovered height moves .below.
  const sized = '.card{height:auto;container-type:size;contain-intrinsic-size:100px 100px}';
  for (const css of [`${sized}.card:hover{contain-intrinsic-size:100px 120px}`, `${sized}.card:hover{contain-intrinsic-height:120px}`, `${sized}.card:hover{contain-intrinsic-block-size:120px}`]) {
    const r = run(css);
    assert.ok(shifts(r).some(d => d.box === '.below' && d.field === 'blockStart' && d.delta === '20') || r.status === 'unknown', `${css}: ${JSON.stringify(r.diagnostics.map(d => [d.code, d.message]))}`);
  }
  // Turning size containment on collapses .card to its padding.
  const r = run('.card{height:auto}.card:hover{container-type:size}');
  assert.ok(shifts(r).some(d => d.box === '.below') || r.status === 'unknown', JSON.stringify(r.diagnostics.map(d => [d.code, d.message])));
});

test('containment and intrinsic-size properties are layout properties, not paint ones', () => {
  // (A state rule is classified by what it declares; these change layout, so they must not be listed as paint.)
  for (const property of ['contain', 'container-type', 'container-name', 'content-visibility', 'contain-intrinsic-block-size', 'contain-intrinsic-inline-size'])
    assert.ok(!paintProperties.includes(property), property);
  // all: initial still resets them: .card is no longer contained, so its content gives it its height again.
  const r = run('.card{height:auto;container-type:size;contain-intrinsic-size:100px 100px}.card.reset{all:initial;display:grid;grid-template-columns:minmax(0,1fr);padding:10px;box-sizing:border-box}', {});
  assert.notEqual(r.status, 'unknown', JSON.stringify(r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message)));
});

test(':hover, :focus and :active changing contain, content-visibility or contain-intrinsic-width lay out again', () => {
  for (const css of ['.card{height:auto}.card:hover{contain:layout}', '.card{height:auto;container-type:inline-size}.card:hover{contain-intrinsic-width:50px}', '.card:hover{content-visibility:auto}', '.card{height:auto;container-type:size;contain-intrinsic-size:100px 100px}.card:active{contain-intrinsic-size:100px 120px}']) {
    const r = run(css);
    // Never a silent pass: the hovered (or pressed) layout is checked, or the rule is Unknown.
    assert.ok(r.status !== 'verified' || !r.diagnostics.some(d => /State selector rules may only change paint/.test(d.message)), css);
  }
  // The hovered layout is compared with the base one: the intrinsic width moves nothing here, the height does.
  assert.ok(shifts(run('.card{height:auto;container-type:size;contain-intrinsic-size:100px 100px}.card:hover{contain-intrinsic-size:100px 80px}')).some(d => d.box === '.below' && d.delta === '-20'));
});
