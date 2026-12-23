// styles() matched every rule against a box each time it was asked, and charged the shared work budget for each rule.
// With one class per node (CSS-in-JS output) the rules grow with the boxes, so a list of repeated rows hit
// U_LAYOUT_LIMIT at about 110 rows, accessibility or not (#56). Only the rules whose subject compound can match the
// box (by id, class or tag) are matched now; the cascade still sees them in source order.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// The #12 shape: a column of checkbox rows, each row with its own classes, an 18px box and a text leaf.
const list = n => {
  let html = '<main><div class="v0"><div class="v1">To do</div><div class="v2">', css = '*{box-sizing:border-box;margin:0;padding:0}html{overflow:hidden;color:#1d2230;background:#fff;font:400 14px/20px Arial}body{display:block}'
    + '.v0{display:flex;flex-direction:column;align-items:flex-start;gap:10px;padding:14px}.v1{font:700 18px/26px Arial;white-space:nowrap;flex:none;width:48px}'
    + '.v2{display:flex;flex-direction:column;align-items:flex-start;gap:4px;flex:none;align-self:stretch}main{display:block;background:#fff}';
  const boxes = {'.v1': {minInlineSize: 48, maxInlineSize: 48, intrinsicBlockSize: 26, wrap: 'nowrap'}};
  for (let i = 0; i < n; i++) {
    html += `<div class="r${i}" role="checkbox" aria-checked="false" tabindex="0"><div class="r${i}-i"></div><div class="r${i}-l">Task ${i}</div></div>`;
    css += `.r${i}{display:flex;align-items:center;gap:8px;height:26px;flex:none;width:68px}.r${i}-i{flex:none;width:18px;height:18px;background:#c9ced9}.r${i}-l{flex:none;font:400 14px/20px Arial;white-space:nowrap}`;
    boxes[`.r${i}-l`] = {minInlineSize: 42, maxInlineSize: 42, intrinsicBlockSize: 20, wrap: 'nowrap'};
  }
  return {html: `${html}</div></div></main>`, css, boxes};
};

test('a list of 160 rows with a class each stays within the work limit (#56)', () => {
  const {html, css, boxes} = list(160);
  const started = performance.now();
  const r = analyzeHTML(html, {name: 'list', css, boxes, viewport: {min: 252, max: 900, height: {min: 300, max: 1200}}});
  const elapsed = performance.now() - started;
  assert.ok(!r.diagnostics.some(d => d.code === 'U_LAYOUT_LIMIT'), r.diagnostics.find(d => d.code === 'U_LAYOUT_LIMIT')?.message);
  assert.notEqual(r.status, 'unknown');
  assert.ok(elapsed < 20000, `took ${Math.round(elapsed)} ms`);
});

test('rules found through different keys keep their source order in the cascade', () => {
  // A 10px or 20px wide child in a 15px clipping parent: verified or violated tells which width won.
  const status = rules => analyzeHTML('<main><div class="p"><div class="a" id="x" data-x></div></div></main>', {name: 'order',
    css: `main{display:block}.p{display:block;width:15px;height:10px;overflow:hidden}.a{display:block;height:10px}${rules}`,
    viewport: {min: 400, max: 400, height: {min: 300, max: 300}}}).status;
  // Same specificity, keyed by class and by nothing (an attribute selector): the later one wins.
  assert.equal(status('[data-x]{width:20px}.a{width:10px}'), 'verified');
  assert.equal(status('.a{width:10px}[data-x]{width:20px}'), 'violated');
  // Keyed by tag and by id: an earlier !important beats a later id; without it the id wins.
  assert.equal(status('main div div{width:20px!important}#x{width:10px}'), 'violated');
  assert.equal(status('main div div{width:20px}#x{width:10px}'), 'verified');
});
