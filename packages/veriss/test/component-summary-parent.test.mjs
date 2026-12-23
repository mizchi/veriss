// ADR-0031 stage 2: a parent checked against its children's summaries. A child's tag is a box that fills what the
// parent allocates and has no intrinsic size; the allocation a(v), over every viewport range of the parent, is checked
// against the child's host widths.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';
import {inferSummary, childPlaceholder, checkChildren} from '../src/component-summary.mjs';

const page = '*{margin:0}body{display:block}';
const rowCSS = '.row{display:grid;grid-template-columns:96px minmax(0,1fr) 96px;gap:8px;padding:0 12px}';
const rowHTML = '<div class="row"><div class="a"></div><div class="mid"></div><div class="b"></div></div>';
// The child: verified from 248px, violated below (E_LAYOUT_TRACKS on [24, 232)).
const child = inferSummary([analyzeHTML(`<html lang="en"><body>${rowHTML}</body></html>`, {name: 'Row', css: page + rowCSS, viewport: {min: 0, max: 1200},
  boxes: {'.a': {minInlineSize: 0}, '.b': {minInlineSize: 0}, '.mid': {minInlineSize: 16}}})], {component: 'Row', file: 'row.html', source: rowHTML, css: page + rowCSS});

const parent = (css, around, {summary = child, viewport = {min: 0, max: 1200}, line} = {}) => {
  const slot = childPlaceholder('Row', 0, line);
  const html = around(slot.html);
  const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', css: page + css, viewport, boxes: {...(html.includes('side') ? {'.side': {minInlineSize: 0}} : {}), ...slot.boxes}});
  return checkChildren(report, [{name: 'Row', summary, ...slot.find(report)}]);
};
const interval = r => `${r.minInclusive ? '[' : '('}${r.minExact}, ${r.maxExact}${r.maxInclusive ? ']' : ')'}`;
const rows = (report, code) => report.diagnostics.filter(d => d.code === code);

const sideCSS = '.p{display:grid;grid-template-columns:100px minmax(0,1fr);gap:8px}';
const side = slot => `<div class="p"><div class="side"></div>${slot}</div>`;

test('a parent that gives the child too little is E_LAYOUT_CHILD_HOST, with the counterexample and the child\'s reason', () => {
  const r = parent(sideCSS, side, {line: 7});
  const [e, ...more] = rows(r, 'E_LAYOUT_CHILD_HOST').filter(d => d.via[0].code === 'E_LAYOUT_TRACKS');
  assert.equal(more.length, 0);
  // a(v) = v - 108 on [108, 1200]; the child's [24, 232) is v in [132, 340).
  assert.equal(interval(e.range), '[132, 340)');
  assert.equal(e.severity, 'error');
  assert.equal(e.box, '<Row>');
  assert.equal(e.line, 7);
  assert.equal(e.witness.allocated, e.witness.viewport - 108);
  assert.deepEqual({component: e.via[0].component, file: e.via[0].file, box: e.via[0].box, fingerprint: e.via[0].fingerprint}, {component: 'Row', file: 'row.html', box: '.row', fingerprint: child.fingerprint});
  // Every violated width of the child is reached somewhere below 356px, and nothing from 356px.
  const violated = rows(r, 'E_LAYOUT_CHILD_HOST').map(d => d.range);
  assert.ok(violated.every(x => Number(x.maxExact) <= 356));
  assert.ok(violated.some(x => x.maxExact === '356' && !x.maxInclusive));
  assert.equal(r.status, 'violated');
  assert.deepEqual(r.dependencies, [{component: 'Row', file: 'row.html', fingerprint: child.fingerprint}]);
});

test('a parent that always gives enough is verified, and the child\'s inside is not in the parent', () => {
  const r = parent(sideCSS, side, {viewport: {min: 356, max: 1200}});
  assert.equal(r.status, 'verified', JSON.stringify(r.diagnostics.map(d => d.code)));
  assert.equal(r.diagnostics.length, 0);
});

test('a width the child\'s summary calls Unknown, or did not analyse, is U_LAYOUT_CHILD_HOST', () => {
  const narrow = {...child, host: {...child.host, analyzed: {...child.host.analyzed, max: 800, maxExact: '800'}, verified: [{...child.host.verified[0], max: 800, maxExact: '800'}]}};
  const r = parent(sideCSS, side, {viewport: {min: 356, max: 1200}, summary: narrow});
  const [u] = rows(r, 'U_LAYOUT_CHILD_HOST');
  assert.equal(interval(u.range), '(908, 1200]');
  assert.equal(r.status, 'unknown');
});

test('a placement that asks for the child\'s own size is U_LAYOUT_CHILD_SIZE', () => {
  for (const [css, around] of [
    ['.p{display:grid;grid-template-columns:100px auto}', side],
    ['.p{display:flex}', slot => `<div class="p">${slot}</div>`],
    ['.p{display:inline-block}', slot => `<div class="p">${slot}</div>`],
  ]) {
    const r = parent(css, around);
    assert.ok(rows(r, 'U_LAYOUT_CHILD_SIZE').length, `${css}: ${r.diagnostics.map(d => d.code)}`);
    assert.equal(r.status, 'unknown', css);
  }
  // A child whose root does not fill its host (fills: false) is the same.
  const r = parent(sideCSS, side, {viewport: {min: 356, max: 1200}, summary: {...child, root: {...child.root, display: 'block', fills: false}}});
  assert.ok(rows(r, 'U_LAYOUT_CHILD_SIZE').length);
});

test('with block sizing, the child\'s height is not known: Unknown', () => {
  const r = parent(sideCSS, side, {viewport: {min: 356, max: 1200, height: {min: 300, max: 900}}});
  assert.equal(r.status, 'unknown');
  assert.ok(rows(r, 'U_LAYOUT_CHILD_SIZE').some(d => d.axis === 'block'), JSON.stringify(r.diagnostics.map(d => d.code)));
});
