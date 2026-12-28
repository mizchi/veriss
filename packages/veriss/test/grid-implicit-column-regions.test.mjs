import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.ts';

// A grid with no grid-template-columns whose items' styles change across the viewport range: its column is sized in each
// part of the range, as for a grid that lists its columns.
const n = v => String(v ?? 0).split('/').map(Number).reduce((a, b) => a / b);
const analyze = (css, body = '<div class="o"><div class="a"></div><div class="b"></div></div>') => analyzeHTML(`<html lang="en"><body>${body}</body></html>`, {name: 'P', block: true, viewport: {min: 200, max: 800, height: {min: 600, max: 600}},
  css: `*{margin:0;box-sizing:border-box}.o{display:grid}.a{width:20px;height:20px}.b{height:10px}${css}`});
const width = (report, box, at) => { const e = report.sizes.find(s => s.box.endsWith(box) && s.range.min <= at && (at < s.range.max || s.range.max === 800)).inlineSize; return n(e.coefficient) * at + n(e.constant); };

test('an item whose width changes in a media query', () => {
  const start = analyze('.o{justify-content:start}@media(min-width:500px){.a{width:90px}}');
  assert.equal(start.status, 'verified', JSON.stringify(start.diagnostics));
  assert.deepEqual([width(start, '.b', 499), width(start, '.b', 500)], [20, 90]);
  // Stretched, the column is the container's width in both parts.
  const stretched = analyze('@media(min-width:500px){.a{width:90px;padding:0 3px}}@media(min-width:700px){.b{padding:0 9px}}');
  assert.equal(stretched.status, 'verified', JSON.stringify(stretched.diagnostics));
  assert.deepEqual([width(stretched, '.b', 300), width(stretched, '.b', 600), width(stretched, '.b', 750)], [300, 600, 750]);
  // The wider item makes the column overflow a narrow container, only from 500px up.
  assert.equal(analyze('.o{width:50px}@media(min-width:500px){.a{width:90px}}').status, 'violated');
});

test('a part whose column is not known stays Unknown', () => {
  const report = analyze('.o{justify-content:start}@media(min-width:500px){.a{width:50%}}');
  assert.equal(report.status, 'unknown');
});
