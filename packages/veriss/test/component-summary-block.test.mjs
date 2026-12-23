// ADR-0031, the child's height: a summary gives the root's block size at each host width h, read from an analysis of
// the component with block sizing (blocks). It holds where it does not depend on the viewport's height, the root has
// no block margins, the analysis decided it, and every state agrees; elsewhere it is Unknown.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';
import {inferSummary, blockProfile} from '../src/component-summary.mjs';

const page = '*{margin:0}';
const widths = {min: 0, max: 1200};
const tall = {...widths, height: {min: 400, max: 900}};
const analyse = (html, css, viewport, boxes = {}) => analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'Card', css: page + css, viewport, boxes});
const summarize = (states, css) => inferSummary(states.map(([html, boxes]) => analyse(html, css, widths, boxes)), {component: 'Card', css: page + css,
  blocks: states.map(([html, boxes]) => analyse(html, css, tall, boxes))});
const interval = r => `${r.minInclusive ? '[' : '('}${r.minExact}, ${r.maxExact}${r.maxInclusive ? ']' : ')'}`;
const pieces = s => s.root.block.map(p => `${interval(p)} ${p.size ? `${p.size.coefficient}h+${p.size.constant}` : p.reason.code}`);
const wrap = '.w{display:flex;flex-wrap:wrap}.a,.b{display:block;width:150px;height:20px}';
const two = '<div class="w"><i class="a"></i><i class="b"></i></div>';

test('the root\'s height at each host width: two 150px items wrap below 300px', () => {
  assert.deepEqual(pieces(summarize([[two]], wrap)), ['[0, 300) 0h+40', '[300, 1200] 0h+20']);
});

test('a summary made without a block analysis gives no height', () => {
  assert.equal(inferSummary([analyse(two, wrap, widths)], {component: 'Card', css: page + wrap}).root.block, null);
});

test('a height that follows the viewport\'s height, a block margin on the root, or states that differ is Unknown', () => {
  const vh = summarize([['<div class="w"><i class="a"></i></div>']], '.w{padding:5px}.a{display:block;height:20vh}');
  assert.ok(vh.root.block.length && vh.root.block.every(p => !p.size && p.reason.code === 'U_SUMMARY_HEIGHT'), JSON.stringify(vh.root.block));
  const margin = summarize([['<div class="w"><i class="a"></i></div>']], '.w{margin-top:8px}.a{display:block;height:20px}');
  assert.ok(margin.root.block.every(p => !p.size), JSON.stringify(margin.root.block));
  // Control: the same card without the margin has its height.
  assert.deepEqual(pieces(summarize([['<div class="w"><i class="a"></i></div>']], '.a{display:block;height:20px}')), ['[0, 1200] 0h+20']);
  const states = summarize([['<div class="w"><i class="a"></i></div>'], ['<div class="w"><i class="a"></i><i class="a"></i></div>']], '.a{display:block;height:20px}');
  assert.ok(states.root.block.every(p => !p.size), JSON.stringify(states.root.block));
});

test('a text whose height the analysis does not know leaves the height Unknown', () => {
  const s = summarize([['<div class="w"><p class="t">text</p></div>', {'.t': {minInlineSize: 0}}]], '');
  assert.ok(s.root.block.every(p => !p.size), JSON.stringify(s.root.block));
});

test('blockProfile: the heights as a box contract of the child\'s placeholder, or null where one is Unknown', () => {
  assert.deepEqual(blockProfile(summarize([[two]], wrap)), [{atLeastInlineSize: 0, blockSize: 40}, {atLeastInlineSize: 300, blockSize: 20}]);
  assert.equal(blockProfile(summarize([['<div class="w"><i class="a"></i></div>']], '.a{display:block;height:20vh}')), null);
  assert.equal(blockProfile(inferSummary([analyse(two, wrap, widths)], {component: 'Card', css: page + wrap})), null);
});

test('an Unknown summary (a module error, a cycle) says it has no heights, no intrinsic widths and no paint context', async () => {
  const {unknownSummary} = await import('../src/component-summary.mjs');
  const s = unknownSummary({component: 'Card', max: 1200});
  assert.equal(s.root.block, null);
  assert.equal(s.root.intrinsic, null);
  assert.equal(s.root.paint, null);
});

test('contentWidths: a fractional width is given exactly; one with no finite decimal is none', async () => {
  const {contentWidths} = await import('../src/component-summary.mjs');
  assert.deepEqual(contentWidths({root: {intrinsic: {min: '41/2', max: '81/2'}}}), {min: 20.5, max: 40.5});
  assert.equal(contentWidths({root: {intrinsic: {min: '1/3', max: null}}}), null);
});

const piece = (min, max, extra) => ({minExact: String(min), maxExact: String(max), min, max, minInclusive: true, maxInclusive: true, ...extra});
test('blockProfile: a fractional height is given exactly', () => {
  assert.deepEqual(blockProfile({root: {block: [piece(0, 1200, {size: {coefficient: '0', constant: '41/2'}})]}}), [{atLeastInlineSize: 0, blockSize: 20.5}]);
});

test('blockProfile: children passed whose heights cover fewer widths than the child\'s give no profile (none past them is known)', () => {
  // A frame 10px taller than its children at every width; its slot is as wide as it. The children's height is known
  // only up to 300px.
  const frame = {root: {block: [piece(0, 1200, {childrenHeight: piece(0, 100000), size: {coefficient: '0', constant: '10', children: '1'}})]},
    slots: [{inline: [piece(0, 1200, {size: {coefficient: '1', constant: '0'}})]}]};
  const content = whole => ({root: {block: [piece(0, whole ? 1200 : 300, {size: {coefficient: '0', constant: '20'}})]}});
  // Control: children known at every width give the frame's height everywhere.
  assert.deepEqual(blockProfile(frame, {content: content(true)}), [{atLeastInlineSize: 0, blockSize: 30}]);
  assert.equal(blockProfile(frame, {content: content(false)}), null);
});
