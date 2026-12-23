import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// An Unknown that a measured value would resolve names it (#231): the box, its path and the contract to give it, so an
// adapter that can measure (veriss-playwright) does not parse the message.
const row = (label = '', css = '') => analyzeHTML('<!doctype html><html lang="en"><body><div class="row"><span class="label">Stroke</span><div class="sw"><button></button><button></button></div></div></body></html>', {
  css: `*{box-sizing:border-box}body{margin:0;width:194px}.row{display:flex;gap:4px}.sw{display:flex;gap:4px}.sw button{width:100px;padding:0;border:0;flex:none}${css}`,
  viewport: {min: 375, max: 375}, ...(label ? {boxes: {'.label': JSON.parse(label)}} : {}),
});
const needs = report => report.diagnostics.flatMap(d => (d.needs ?? []).map(n => ({code: d.code, ...n})));

test('text without a content width in a flex row names the box and the contract it needs', () => {
  const r = row();
  assert.equal(r.status, 'unknown');
  assert.deepEqual(needs(r), [{code: 'U_LAYOUT_FLEX', path: 'Document/0/0/0', box: '.label', contract: 'minInlineSize'}]);
});

test('given the contracts it names, the row is laid out and its overflow reported', () => {
  const r = row('{"minInlineSize":45,"maxInlineSize":45}');
  assert.deepEqual(needs(r), []);
  assert.equal(r.status, 'violated', JSON.stringify(r.diagnostics));
});
