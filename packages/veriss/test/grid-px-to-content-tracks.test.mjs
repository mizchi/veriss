import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.ts';

// Columns that start at a px width and grow up to their content: minmax(px, max-content | auto | min-content).
const n = v => String(v ?? 0).split('/').map(Number).reduce((a, b) => a / b);
const analyze = (columns, css = '', body = '<i class="a"></i><i class="b"></i>') => analyzeHTML(`<html lang="en"><body><div class="o">${body}</div></body></html>`,
  {name: 'P', block: true, viewport: {min: 200, max: 800, height: {min: 600, max: 600}}, css: `*{margin:0;box-sizing:border-box}.o{display:grid;grid-template-columns:${columns}}.o>*{display:block;height:20px}${css}`});
// The x of the second column (the first one's width) at a viewport width.
const first = (report, width) => {
  assert.notEqual(report.status, 'unknown', JSON.stringify(report.diagnostics.find(d => d.severity === 'unknown')?.message));
  const e = report.sizes.find(s => s.box.endsWith('.b') && s.range.min <= width && width <= s.range.max).rect.inlineStart;
  return n(e.coefficient) * width + n(e.constant);
};

test('minmax(px, max-content): from the px width to its widest item', () => {
  assert.equal(first(analyze('minmax(50px, max-content) minmax(0, 1fr)', '.a{width:120px}'), 800), 120);
  assert.equal(first(analyze('minmax(50px, max-content) minmax(0, 1fr)', '.a{width:30px}'), 800), 50);
  assert.equal(first(analyze('minmax(0, max-content) minmax(0, 1fr)', '.a{width:30px}'), 800), 30);
  assert.equal(first(analyze('minmax(3em, max-content) minmax(0, 1fr)', '.o{font-size:20px}.a{width:30px}'), 800), 60);
  // It grows by the free space only: beside a 250px column.
  const beside = analyze('minmax(50px, max-content) 250px', '.a{width:120px}');
  assert.deepEqual([first(beside, 200), first(beside, 350), first(beside, 800)], [50, 100, 120]);
});

test('minmax(px, auto) also stretches, and minmax(px, min-content) stops at the narrowest content', () => {
  assert.equal(first(analyze('minmax(50px, auto) 100px', '.a{width:120px}'), 800), 700);
  assert.equal(first(analyze('minmax(50px, auto) 100px', '.o{justify-content:start}.a{width:120px}'), 800), 120);
  assert.equal(first(analyze('minmax(50px, min-content) 100px', '.a{width:120px}'), 800), 120);
});

test('what its content does not decide stays Unknown', () => {
  assert.equal(analyze('minmax(50px, max-content) 1fr', '.a{grid-column:span 2}').status, 'unknown');
  assert.equal(analyze('minmax(50px, max-content) 1fr', '', '<p class="a">text</p><i class="b"></i>').status, 'unknown');
  assert.equal(analyze('minmax(5%, max-content) 1fr', '.a{width:120px}').status, 'unknown');
});
