// The automatic minimum of a row flex item that has a specified width (CSS Flexbox 1 §4.5): with min-width auto and
// overflow visible it is min(the specified size suggestion, the content size suggestion), the width and the min-content
// width of its content. Where the content's min-content width is known (px-wide blocks, text with a width contract,
// nested flex rows of those) the item shrinks to that minimum and no further; where it is not, the row stays Unknown.
// The common breakage it decides: a fixed-width label beside a flex row of nowrap text (a long name or badge) in an
// admin dashboard, which cannot shrink below its text and pushes the row past its container.
// Expected geometry measured in Chromium, Firefox and WebKit (e2e/layout-flex.spec.mjs).
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const base = '*{margin:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr)}';
const run = (css, body, {boxes, vw = [300, 300]} = {}) => analyzeHTML(`<html lang="en"><body>${body}</body></html>`, {name: 'P', css: base + css, viewport: {min: vw[0], max: vw[1], height: {min: 400, max: 400}}, ...(boxes ? {boxes} : {})});
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => `${d.code} ${d.message}`);
const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
const at = (r, sel, w) => { const s = r.sizes.find(x => x.box === sel && x.rect && x.range.min <= w && w <= x.range.max); const v = a => num(a.constant) + w * num(a.coefficient); return s && [v(s.rect.inlineStart), v(s.rect.inlineSize)]; };

// .a: 200px wide; its content is one block .k of width K. .b does not shrink: 200px.
const pair = k => [`.row{display:flex;height:20px}.a{width:200px;height:20px}.k{width:${k}px;height:10px}.b{flex:none;width:200px;height:20px}`, '<div class="row"><div class="a"><div class="k"></div></div><div class="b"></div></div>'];

test('a px-width item shrinks to the min-content width of its content (content size suggestion below the width)', () => {
  const r = run(...pair(50));
  assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
  assert.deepEqual(at(r, '.a', 300), [0, 100]);
  assert.deepEqual(at(r, '.b', 300), [100, 200]);
});

test('a px-width item stops at its content: the row overflows (violated)', () => {
  const r = run(...pair(150));
  assert.equal(r.status, 'violated', JSON.stringify(unknowns(r)));
  assert.ok(r.diagnostics.some(d => d.code === 'E_LAYOUT_TRACKS'), JSON.stringify(r.diagnostics.map(d => d.code)));
  assert.deepEqual(at(r, '.a', 300), [0, 150]);
  assert.deepEqual(at(r, '.b', 300), [150, 200]);
});

test('content wider than the width: the specified size suggestion (the width) is the minimum', () => {
  const r = run(...pair(250));
  assert.equal(r.status, 'violated', JSON.stringify(unknowns(r)));
  assert.deepEqual(at(r, '.a', 300), [0, 200]);
});

test('min-width: 0 (or a scroll container) lets it shrink below its content', () => {
  for (const fix of ['.a{min-width:0;overflow:hidden}', '.a{overflow:hidden}']) {
    const [css, html] = pair(150);
    const r = run(css + fix, html);
    // (The clipped 150px child is still reported, E_LAYOUT_ITEM_SIZE: the row itself fits.)
    assert.notEqual(r.status, 'unknown', `${fix}: ${JSON.stringify(unknowns(r))}`);
    assert.ok(!r.diagnostics.some(d => d.code === 'E_LAYOUT_TRACKS'), fix);
    // (A scroll container publishes no rectangle; .b shows where it ends.)
    assert.deepEqual(at(r, '.b', 300), [100, 200], fix);
  }
});

// (A percentage-width child counts as auto in the min-content width (CSS Sizing 3 §5.2.1; measured, also inside a
// px-width item); one with a percentage min-width is not modeled.)
test('content whose min-content width is not known keeps the row Unknown', () => {
  const cyclic = run('.row{display:flex;height:20px}.a{width:200px;height:20px}.k{width:50%;height:10px}.b{flex:none;width:200px;height:20px}', '<div class="row"><div class="a"><div class="k"></div></div><div class="b"></div></div>');
  assert.notEqual(cyclic.status, 'unknown', JSON.stringify(unknowns(cyclic)));
  const r = run('.row{display:flex;height:20px}.a{width:200px;height:20px}.k{width:50%;min-width:10%;height:10px}.b{flex:none;width:200px;height:20px}', '<div class="row"><div class="a"><div class="k"></div></div><div class="b"></div></div>');
  assert.equal(r.status, 'unknown');
  assert.ok(unknowns(r).some(m => /U_LAYOUT_FLEX/.test(m)), JSON.stringify(unknowns(r)));
});

test('a row that does not shrink never needs the minimum (decided even with unmeasured content)', () => {
  const r = run('.row{display:flex;height:20px}.a{width:100px;height:20px}.k{width:50%;height:10px}.b{flex:none;width:100px;height:20px}', '<div class="row"><div class="a"><div class="k"></div></div><div class="b"></div></div>');
  assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
});

// An admin dashboard's title row: a 110px nowrap label, then a flex row of two nowrap badges (a brand and a long
// campaign name). The label shrinks to its text; the badge row cannot shrink below its badges and overflows the page.
const title = (fix = '') => [
  `.title{display:flex;padding:0 10px}.lab{width:110px;white-space:nowrap;font:14px/22px Arial}.names{display:flex;margin-left:5px}.names span{white-space:nowrap;padding:0 5px;margin-left:5px;font:12px/22px Arial}${fix}`,
  '<main><div class="title"><label class="lab">Campaign</label><p class="names"><span class="brand">Brand: Sample</span><span class="camp">Campaign: Sample Advertising Holdings International Autumn Video Campaign</span></p></div></main>'];
const titleBoxes = {
  '.lab': {minInlineSize: 60, maxInlineSize: 60, intrinsicBlockSize: 22, wrap: 'nowrap'},
  '.brand': {minInlineSize: 80, maxInlineSize: 80, intrinsicBlockSize: 22, wrap: 'nowrap'},
  '.camp': {minInlineSize: 420, maxInlineSize: 420, intrinsicBlockSize: 22, wrap: 'nowrap'}};

test('admin title row: a long nowrap name overflows narrow viewports (violated), the label at its text width', () => {
  const r = run(...title(), {boxes: titleBoxes, vw: [320, 1280]});
  assert.equal(r.status, 'violated', JSON.stringify(unknowns(r)));
  assert.ok(r.diagnostics.some(d => d.code === 'E_LAYOUT_TRACKS' && d.severity === 'error'), JSON.stringify(r.diagnostics.map(d => d.code)));
  // At 320px the content width is 300: the names take 5 + (5 + 90) + (5 + 430) = 535, and the label its text, 60.
  assert.deepEqual(at(r, '.lab', 320), [10, 60]);
  // Wide viewports fit: label 110px, then the names.
  assert.deepEqual(at(r, '.lab', 1280), [10, 110]);
});

test('admin title row fixed with min-width: 0 and ellipsis on the names: verified', () => {
  const r = run(...title('.names{min-width:0;overflow:hidden}.names span{overflow:hidden;text-overflow:ellipsis}'), {boxes: titleBoxes, vw: [320, 1280]});
  assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
});

test('admin title row without a width contract on the label text stays Unknown', () => {
  const {['.lab']: _, ...rest} = titleBoxes;
  const r = run(...title(), {boxes: rest, vw: [320, 1280]});
  assert.equal(r.status, 'unknown');
});

// A percentage width: the automatic minimum is min(the share, the content's min-content width). Where the share is
// below the content, the minimum is the share itself and the item does not shrink at all.
test('a percentage-width item: min(share, content) — at narrow widths it keeps its share and the row overflows', () => {
  const r = run('.row{display:flex;height:20px}.a{width:40%;height:20px}.k{width:200px;height:10px}.b{flex:none;width:200px;height:20px}', '<div class="row"><div class="a"><div class="k"></div></div><div class="b"></div></div>', {vw: [300, 600]});
  assert.equal(r.status, 'violated', JSON.stringify(unknowns(r)));
  // 300: the share 120 is below the content (200), so .a stays 120 and .b overflows to 320.
  assert.deepEqual(at(r, '.a', 300), [0, 120]);
  assert.deepEqual(at(r, '.b', 300), [120, 200]);
  assert.deepEqual(at(r, '.a', 600), [0, 240]);
});

test('percentage-width items with known content shrink to the room left', () => {
  const r = run('.row{display:flex;height:20px}.a,.b{width:70%;height:20px}.k{width:100px;height:10px}', '<div class="row"><div class="a"><div class="k"></div></div><div class="b"><div class="k"></div></div></div>');
  assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
  assert.deepEqual(at(r, '.a', 300), [0, 150]);
  assert.deepEqual(at(r, '.b', 300), [150, 150]);
});

// Shrink weights are inner sizes P·W − e: with the same e / P on every shrinking item they stay proportional to P.
test('percentage-width items with proportional edges shrink by their shares', () => {
  const r = run('.row{display:flex;height:20px}.a{width:60%;padding:0 6px;height:20px}.b{width:80%;padding:0 8px;height:20px}.k{width:10px;height:10px}', '<div class="row"><div class="a"><div class="k"></div></div><div class="b"><div class="k"></div></div></div>');
  assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
  // 180 + 240 in 300: 120 to take, 6 : 8 → 51 3/7 and 68 4/7.
  const [, a] = at(r, '.a', 300), [bx, b] = at(r, '.b', 300);
  assert.ok(Math.abs(a - 900 / 7) < 1e-9 && Math.abs(bx - 900 / 7) < 1e-9 && Math.abs(b - 1200 / 7) < 1e-9, JSON.stringify([a, bx, b]));
  // Edges that are not proportional (6px and 6px on 60% and 80%) stay Unknown.
  const other = run('.row{display:flex;height:20px}.a{width:60%;padding:0 6px;height:20px}.b{width:80%;padding:0 6px;height:20px}.k{width:10px;height:10px}', '<div class="row"><div class="a"><div class="k"></div></div><div class="b"><div class="k"></div></div></div>');
  assert.equal(other.status, 'unknown');
});

// overflow: hidden on an auto-width item: no automatic minimum, and its max-content width is still its flex base size.
test('a clipping item with an auto width takes its max-content width as its base and shrinks to 0', () => {
  const r = run('.row{display:flex;height:20px}.a{overflow:hidden;height:20px}.k{width:150px;height:10px}.b{flex:none;width:100px;height:20px}', '<div class="row"><div class="a"><div class="k"></div></div><div class="b"></div></div>', {vw: [200, 400]});
  assert.notEqual(r.status, 'unknown', JSON.stringify(unknowns(r)));
  assert.deepEqual(at(r, '.b', 400), [150, 100]);
  assert.deepEqual(at(r, '.b', 200), [100, 100]);
  // overflow: auto may add a scrollbar to that width: Unknown.
  assert.equal(run('.row{display:flex;height:20px}.a{overflow:auto;height:20px}.k{width:150px;height:10px}.b{flex:none;width:100px;height:20px}', '<div class="row"><div class="a"><div class="k"></div></div><div class="b"></div></div>', {vw: [200, 400]}).status, 'unknown');
});

test('a percentage-width item that does not shrink keeps its share whatever its content (not measured)', () => {
  const r = run('.row{display:flex;height:20px}.a{width:40%;flex-shrink:0;height:20px}.k{width:200px;height:10px}.b{flex:none;width:50px;height:20px}', '<div class="row"><div class="a"><div class="k"></div></div><div class="b"></div></div>', {vw: [300, 600]});
  assert.notEqual(r.status, 'unknown', JSON.stringify(unknowns(r)));
  assert.deepEqual(at(r, '.a', 300), [0, 120]);
});
