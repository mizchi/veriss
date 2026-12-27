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

test('columns are sized from the items the layout places there: in order-modified order, through display: contents', () => {
  for (const column of ['minmax(50px, max-content)', 'minmax(50px, auto)', 'minmax(50px, min-content)', 'max-content', 'auto', '1fr']) {
    const at = (css, body, width = 800) => { const report = analyze(`${column} minmax(0, 1fr)`, `.a{width:120px}.b{width:30px}.c{width:200px}${css}`, body); assert.notEqual(report.status, 'unknown', JSON.stringify(report.diagnostics[0]?.message));
      const e = report.sizes.find(s => s.box.endsWith('.a') && s.range.min <= width && width <= s.range.max).rect.inlineStart; return n(e.coefficient) * width + n(e.constant); };
    const px = /50px/.test(column) ? 50 : 30, items = '<i class="a"></i><i class="b"></i>';
    if (column !== '1fr') {
      // .b comes first, so the first column holds it and .a starts after it.
      assert.equal(at('.a{order:1}', items), px, column);
      assert.equal(at('.b{order:-1}', items), px, column);
      // Only from 400px up.
      assert.equal(at('@media(min-width:400px){.a{order:1}}', items), px, column);
      assert.equal(at('@media(min-width:400px){.a{order:1}}', items, 300), 0, column);
      // An empty display: contents box takes no cell, and a full one gives its children: .c is under .b, not beside it.
      assert.equal(at('.z{display:contents}', '<i class="z"></i><i class="b"></i><i class="a"></i>'), px, column);
      assert.equal(at('.z{display:contents}.o>.z>*{display:block;height:20px}', '<i class="b"></i><i class="z"><i class="a"></i><i class="c"></i></i>'), 200, column);
    }
    else assert.equal(at('.a{order:1}', items, 200), 100, column);
  }
  // An open details lays its first summary out first; a closed one, only that.
  for (const open of ['open', '']) {
    const report = analyzeHTML(`<html lang="en"><body><details ${open} class="o"><div class="a"></div><summary class="b"></summary></details></body></html>`, {name: 'P', block: true, viewport: {min: 100, max: 800, height: {min: 600, max: 600}},
      css: '*{margin:0;box-sizing:border-box}.o{display:grid;grid-template-columns:auto minmax(0,1fr)}.a{width:90px;height:20px}.b{display:block;width:10px;height:20px}'});
    assert.equal(report.status, 'verified', JSON.stringify(report.diagnostics));
    if (open) assert.equal(n(report.sizes.find(s => s.box.endsWith('.a')).rect.inlineStart.constant), 10);
  }
});
