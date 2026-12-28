import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.ts';

// Container queries where a column or an item is sized from its content: the grid or flex box may be the container.
const n = v => String(v ?? 0).split('/').map(Number).reduce((a, b) => a / b);
const analyze = (css, body) => analyzeHTML(`<html lang="en"><body>${body}</body></html>`, {name: 'P', block: true, viewport: {min: 200, max: 800, height: {min: 600, max: 600}},
  css: `*{margin:0;box-sizing:border-box}.a{width:20px;height:20px}.b{width:30px;height:20px}${css}`});
const at = (report, box, width, key = 'x') => {
  assert.notEqual(report.status, 'unknown', JSON.stringify(report.diagnostics.find(d => d.severity === 'unknown')?.message));
  const row = report.sizes.find(s => s.box.endsWith(box) && s.range.min <= width && (width < s.range.max || s.range.max === 800)), e = key === 'x' ? row.rect.inlineStart : row.inlineSize;
  return n(e.coefficient) * width + n(e.constant);
};
const items = '<div class="o"><div class="a"></div><div class="b"></div></div>';

test('a grid that is the container: its columns follow the items the query styles', () => {
  for (const [type, query] of [['container-type:inline-size', ''], ['container:main / inline-size', 'main']]) for (const column of ['auto', 'max-content', 'minmax(10px, max-content)']) {
    const report = analyze(`.o{${type};display:grid;grid-template-columns:${column} minmax(0,1fr);padding:0 20px}@container ${query} (min-width:300px){.a{width:90px}}`, items);
    // The query sees the content width: 300px from a 340px viewport up.
    assert.deepEqual([at(report, '.b', 330), at(report, '.b', 350), at(report, '.b', 800)], [40, 110, 110], `${query} ${column}`);
    assert.equal(report.status, 'verified');
  }
});

test('the nearest container answers, and a named query skips the others', () => {
  const nested = '<div class="w"><div class="o"><div class="a"></div><div class="b"></div></div></div>';
  const css = '.w{container:main / inline-size}.o{container-type:inline-size;width:150px;display:grid;grid-template-columns:auto minmax(0,1fr)}';
  assert.equal(at(analyze(`${css}@container (min-width:300px){.a{width:90px}}`, nested), '.b', 800), 20);
  assert.equal(at(analyze(`${css}@container main (min-width:300px){.a{width:90px}}`, nested), '.b', 800), 90);
});

test('a flex box that is the container: its content-sized items follow the query', () => {
  for (const extra of ['', 'flex-direction:column;align-items:flex-start']) {
    const report = analyze(`.o{container:main / inline-size;display:flex;${extra}}.a{width:auto}.k{width:15px;height:10px}@container main (min-width:300px){.a{padding:0 1px}.k{width:70px}}`, '<div class="o"><div class="a"><div class="k"></div></div></div>');
    assert.deepEqual([at(report, '.a', 250, 'width'), at(report, '.a', 500, 'width')], [15, 72], extra);
  }
});

test('a query that reaches a container whose width is not known there is Unknown', () => {
  // A display: contents box has no size to query (the browsers evaluate its queries as false).
  const report = analyze('.o{display:grid;grid-template-columns:auto 1fr}.z{display:contents;container-type:inline-size}@container (max-width:500px){.a{width:90px}}', '<div class="o"><div class="z"><div class="a"></div></div><div class="b"></div></div>');
  assert.equal(report.status, 'unknown');
});

test('an image size the layout did not measure for: an error only where every answer of the container query leaves it undeclared', () => {
  const codes = (rules, body = '<div class="o"><img class="i" src="x.png"></div>') => analyze(`.o{container-type:inline-size}.i{display:block}${rules}`, body).diagnostics.filter(d => d.box === '.i' && (d.code === 'E_LAYOUT_IMAGE_SIZE_UNDECLARED' || d.declaration)).map(d => d.code);
  const E = ['E_LAYOUT_IMAGE_SIZE_UNDECLARED'], U = ['U_LAYOUT_IMAGE'], q = (rule, query = 'min-width:1px') => `@container (${query}){${rule}}`;
  assert.deepEqual(codes(''), E);
  assert.deepEqual(codes(q('.i{opacity:1}')), E);
  assert.deepEqual(codes(q('.i{width:10px;height:10px}')), U);
  assert.deepEqual(codes(q('.o .p{display:none}'), '<div class="o"><div class="p"><img class="i" src="x.png"></div></div>'), U);
  // Each query alone too: shown when neither or both match, hidden when only the first does.
  assert.deepEqual(codes(q('.i{display:none}') + q('.i{display:block}', 'max-width:1px')), U);
  assert.deepEqual(codes(q('.i{width:auto;height:auto}'), '<div class="o"><img class="i" src="x.png" width="10" height="10"></div>'), U);
});

test('a fieldset that is a container keeps the border its legend is rendered in', () => {
  const border = type => analyze(`.o{${type}min-width:0;display:grid;border:2px solid;padding:0;grid-template-columns:auto 1fr}legend{width:20px;height:30px;padding:0}`, '<fieldset class="o"><legend></legend><div class="a"></div></fieldset>').sizes.find(s => s.box.endsWith('.o'));
  const plain = border(''), container = border('container-type:inline-size;');
  for (const key of ['paddingBlockSize', 'borders']) assert.deepEqual(container[key], plain[key], key);
});
