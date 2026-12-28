import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.ts';

// An auto row of a grid with a height: it starts at its items' minimum (the min-height, where there is one) and grows
// into the free space up to their content's height.
const n = v => String(v ?? 0).split('/').map(Number).reduce((a, b) => a / b);
const analyze = (css, body = '<div class="f"><div class="k"></div></div><div class="z"></div>') => analyzeHTML(`<html lang="en"><body><div class="o">${body}</div></body></html>`, {name: 'P', block: true, viewport: {min: 200, max: 800, height: {min: 600, max: 600}},
  css: `*{margin:0;box-sizing:border-box}.o{display:grid}.k{height:60px}.z{height:15px}${css}`});
const block = (report, box) => { const r = report.sizes.find(s => s.box.endsWith(box)); return [n(r.rect.blockStart.constant), n(r.blockSize.constant)]; };
const own = report => report.diagnostics.filter(d => d.box === '.o').map(d => d.code);

test('the row is as tall as the free space leaves, between the min-height and the content', () => {
  for (const [css, f, z] of [['.o{height:100px;align-content:start}.f{min-height:30px}', [0, 60], [60, 15]], ['.o{height:60px}.f{min-height:30px}', [0, 45], [45, 15]],
    ['.o{height:60px;gap:5px}.f{min-height:0}', [0, 40], [45, 15]], ['.o{height:60px}.f{min-height:30px;margin:3px 0}', [3, 39], [45, 15]]]) {
    const report = analyze(css);
    assert.deepEqual([block(report, '.f'), block(report, '.z')], [f, z], css);
    // The rows fit: it is the item whose content does not.
    assert.deepEqual(own(report), [], css);
  }
});

test('below the minimum the rows overflow the grid', () => {
  const report = analyze('.o{height:40px}.f{min-height:30px}');
  assert.deepEqual([block(report, '.f'), block(report, '.z')], [[0, 30], [30, 15]]);
  assert.deepEqual(own(report), ['E_LAYOUT_TRACKS']);
});

test('rows share the free space equally, each up to its content', () => {
  const report = analyze('.o{height:100px}.f{min-height:10px}.g{min-height:20px}.g .k{height:28px}', '<div class="f"><div class="k"></div></div><div class="g"><div class="k"></div></div><div class="z"></div>');
  // 100 - (10 + 20 + 15) = 55 free: .g takes 8 of it, .f the other 47.
  assert.deepEqual([block(report, '.f'), block(report, '.g'), block(report, '.z')], [[0, 57], [57, 28], [85, 15]]);
});

test('an item without a min-height keeps its content height, in the same row too', () => {
  assert.deepEqual(block(analyze('.o{height:50px}'), '.f'), [0, 60]);
  assert.deepEqual(block(analyze('.o{height:50px;grid-template-columns:1fr 1fr}.f{min-height:30px}.z{height:55px}'), '.f'), [0, 55]);
});

test('a min-height that is not a length here is Unknown only where the content does not fit', () => {
  assert.equal(analyze('.o{height:50px}.f{min-height:50%}').status, 'unknown');
  assert.equal(analyze('.o{height:90px}.f{min-height:0}').status, 'verified');
});
