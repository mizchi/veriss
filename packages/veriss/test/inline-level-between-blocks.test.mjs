import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {analyzeHTML} from '../src/html.mjs';
import {loadTextMetrics} from '../src/text-node.mjs';

// #166, first shape: one inline-level box between block-level siblings (a button after a heading, an input after its
// block label). CSS 2 §9.2.1.1 wraps it in an anonymous block box, where it is alone on its line: the line is laid out
// as a block whose only content is that box (checklist I22). Measured in Chromium, Firefox and WebKit
// (e2e/layout-inline-align.spec.mjs).
const file = fileURLToPath(new URL('../text-metrics/fixtures/roboto-variable.ttf', import.meta.url));
const metrics = await loadTextMetrics({fonts: {Roboto: {file}}});
const font = (size, lineHeight) => ({family: 'Roboto', size, lineHeight, weight: 400});
const base = '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}body{font-family:Roboto;font-weight:400}'
  + '.p{font-size:16px;line-height:24px}.h,.n2{display:block;font-size:16px;line-height:24px}.c{display:inline-block;font-size:14px;line-height:20px;padding:6px 12px;border:1px solid #000}';
const one = content => ({text: {font: font(16, 24), content}, wrap: 'one-line'});
const boxes = {'.c': {text: {font: font(14, 20), content: 'Save'}, wrap: 'one-line'}, '.h': one('Title'), '.n2': one('Note')};
const run = (inner, css = '') => analyzeHTML(`<html lang="en"><body><div class="p">${inner}</div><div class="n"></div></body></html>`,
  metrics.resolveOptions({name: 'P', css: base + css, viewport: {min: 320, max: 800, height: {min: 600, max: 900}}, boxes}));
const value = (a, vw) => Number(String(a.coefficient).split('/').reduce((p, c) => p / c)) * vw + Number(String(a.constant).split('/').reduce((p, c) => p / c));
const rect = (r, box, vw) => { const s = r.sizes.find(s => s.box === box && s.rect && s.range.min <= vw && vw <= s.range.max); return s && ['inlineStart', 'blockStart', 'inlineSize', 'blockSize'].map(k => Math.round(value(s.rect[k], vw) * 1e6) / 1e6); };
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message);
const save = metrics.resolveBoxes({x: boxes['.c']}).x.minInlineSize + 26;

test('an inline-block between two blocks is alone on its line, laid out as when it is the only content', () => {
  const r = run('<p class="h">Title</p><div class="c">Save</div><p class="n2">Note</p>');
  assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
  for (const vw of [320, 800]) assert.deepEqual(rect(r, '.c', vw), [0, 24, Math.round(save * 1e6) / 1e6, 34], `${vw}`);
  assert.deepEqual(rect(r, '.n2', 500), [0, 58, 500, 24]);
  assert.deepEqual(rect(r, '.p', 500), [0, 0, 500, 82]);
});

test('text-align: right moves it within its anonymous line as it does a lone box', () => {
  const r = run('<p class="h">Title</p><div class="c">Save</div><p class="n2">Note</p>', '.p{text-align:right}');
  assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
  assert.deepEqual(rect(r, '.c', 500), [Math.round((500 - save) * 1e6) / 1e6, 24, Math.round(save * 1e6) / 1e6, 34]);
});

test('two inline-level boxes, or text beside the box, between the blocks are still Unknown', () => {
  for (const inner of ['<p class="h">Title</p><div class="c">Save</div><div class="c">Save</div><p class="n2">Note</p>', '<p class="h">Title</p>Label <div class="c">Save</div><p class="n2">Note</p>'])
    assert.equal(run(inner).status, 'unknown', inner);
});

// Block flow ignores order (measured in Chromium, Firefox and WebKit: a block or an inline-block with order: -1 stays
// where the DOM puts it), so the box keeps its DOM neighbours both for the isolation check and for its place.
test('order does not move a child of block flow, so the box stays between its DOM neighbours', () => {
  const r = run('<p class="h">Title</p><div class="c">Save</div><p class="n2">Note</p>', '.c{order:-1}');
  assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
  assert.deepEqual(rect(r, '.c', 500), [0, 24, Math.round(save * 1e6) / 1e6, 34]);
  assert.deepEqual(rect(r, '.h', 500), [0, 0, 500, 24]);
  const blocks = run('<p class="h">Title</p><div class="c">Save</div><p class="n2">Note</p>', '.c{display:block}.n2{order:-1}');
  assert.deepEqual([rect(blocks, '.h', 500)[1], rect(blocks, '.c', 500)[1], rect(blocks, '.n2', 500)[1]], [0, 24, 58]);
});

// An open details renders its first summary first and the rest after it, whatever the DOM order (measured in Chromium,
// Firefox and WebKit: a summary written after an inline-block is still above it).
test('an open details lays out its summary before the content written ahead of it', () => {
  const html = '<html lang="en"><body><details class="p" open><div class="c">Save</div><summary class="h">Title</summary><p class="n2">Note</p></details><div class="n"></div></body></html>';
  const r = analyzeHTML(html, metrics.resolveOptions({name: 'P', css: base + 'summary{list-style:none}', viewport: {min: 320, max: 800, height: {min: 600, max: 900}}, boxes}));
  assert.notEqual(r.status, 'unknown', JSON.stringify(unknowns(r)));
  assert.deepEqual([rect(r, '.h', 500)[1], rect(r, '.c', 500)[1], rect(r, '.n2', 500)[1]], [0, 24, 58]);
});
