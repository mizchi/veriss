// #56: a U_LAYOUT_LIMIT says where the analysis's work went, so a page that trips it can be told apart: style matching
// (rules tried on each box), layout states (the pieces a region is split into) or custom properties, and which boxes'
// style matching cost the most. The limit itself still makes the page Unknown, never verified.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

test('a page past the work limit is Unknown, and the limit reports where the work went', () => {
  // Attribute selectors are tried on every box (no class, id or tag key): 2000 of them on 1500 boxes.
  let css = 'main{display:block}.b{display:block;height:10px}';
  for (let i = 0; i < 2000; i++) css += `[data-k${i}]{height:${i % 7}px}`;
  const r = analyzeHTML(`<main>${'<div class="b"></div>'.repeat(1500)}</main>`, {name: 'L', css, viewport: {min: 300, max: 600, height: {min: 400, max: 400}}});
  assert.equal(r.status, 'unknown');
  const limit = r.diagnostics.find(d => d.code === 'U_LAYOUT_LIMIT');
  assert.ok(limit?.work, JSON.stringify(r.diagnostics.map(d => d.code)));
  assert.ok(limit.work.total >= 2_000_000);
  const kinds = Object.entries(limit.work.byKind);
  assert.equal(kinds[0][0], 'style matching');
  assert.ok(kinds[0][1] > 0.9 * limit.work.total);
  assert.equal(limit.work.styleMatchingByBox[0].box, '.b');
  assert.ok(limit.work.styleMatchingByBox.length <= 5);
});
