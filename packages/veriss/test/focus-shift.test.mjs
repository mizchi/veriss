import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// A :focus rule that changes the size moves what follows (W_LAYOUT_FOCUS_SHIFT).
const g = 'display:grid;grid-template-columns:minmax(0,1fr)';
const run = focus => analyzeHTML('<html lang="en"><body><main class="p"><h1 class="t" aria-label="T"></h1><a class="l" href="/x" aria-label="X"></a><div class="next"></div></main></body></html>', {name: 'P', css: `*{box-sizing:border-box;margin:0}html,body{${g}}.p{${g};background:#fff}.t{height:10px}.l{display:block;height:30px;background:#246;outline:2px solid #000}.next{height:20px}${focus}`, viewport: {min: 320, max: 800, height: {min: 600, max: 900}}, accessibility: true});
const shifts = report => (report.layoutWarnings ?? []).filter(w => w.code === 'W_LAYOUT_FOCUS_SHIFT').map(w => [w.box, w.field, w.delta]);

test('a :focus rule that grows the box moves the next one; outline and color do not', () => {
  assert.deepEqual(shifts(run('.l:focus{height:36px}')), [['.next', 'blockStart', '6']]);
  assert.deepEqual(shifts(run('.l:focus{outline:3px solid #f00}')), []);
  assert.deepEqual(shifts(run('.l:focus{background:#000}')), []);
});

// Each focused re-layout starts from the unfocused tree: with layout contracts (an adapter's text markers) and two
// focusable boxes, the second re-layout used to find the contracts the first one had written into the shared copy and
// threw "Ambiguous layout contracts" (the whole state became W_LINT_ANALYSIS_FAILED).
test('two focusable boxes with contracts and a layout-changing :focus-visible rule are each laid out focused', () => {
  const css = `*{box-sizing:border-box;margin:0}html,body{${g}}.p{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));background:#fff}.b{padding:8px;border:1px solid #000;background:#fff;color:#000}.b:focus-visible{position:relative;z-index:1;outline:3px solid #000}`;
  const report = analyzeHTML('<html lang="en"><body><main class="p"><button class="b t0" type="button">One</button><button class="b t1" type="button">Two</button></main></body></html>',
    {name: 'P', css, viewport: {min: 320, max: 800, height: {min: 600, max: 900}}, accessibility: true, boxes: {'.t0': {minInlineSize: 0, intrinsicBlockSize: 24}, '.t1': {minInlineSize: 0, intrinsicBlockSize: 24}}});
  assert.notEqual(report.status, 'unknown', JSON.stringify(report.diagnostics?.filter(d => d.severity === 'unknown')));
});
