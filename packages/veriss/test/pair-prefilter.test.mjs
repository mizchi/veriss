// The pair rules (text-obscured and its kin, text-collision) skip a (target, cover) pair whose bounds leave a gap, so a
// page of repeated rows is not judged pair by exact pair. What they compare lies outside the border box in these cases:
// a text start or a first line below a box shorter than its line, and nowrap text past its box. A filter on the border
// boxes would drop them; each case is reported, and a control just out of reach is not.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';
import {loadTextMetrics} from '../src/text-node.mjs';
import { fileURLToPath } from 'node:url';

const viewport = {min: 320, max: 800, height: {min: 480, max: 900}};
const roboto = {family: 'Roboto', size: 16, lineHeight: 24, weight: 400};
const metrics = await loadTextMetrics({fonts: {Roboto: {file: fileURLToPath(new URL('../text-metrics/fixtures/roboto-variable.ttf', import.meta.url))}}});
const codes = (report, code) => report.diagnostics.filter(d => d.code === code).map(d => d.box);

test('text-start-obscured: a cover below a box shorter than its line still hides the text start', () => {
  // .t is 10px tall with a 24px line: its text starts at y = 12, below its box. The cover's top is 11px (it holds
  // y - 1 = 11); at 14px it does not.
  const html = '<html lang="en"><body><main class="m"><div class="b"><p class="t">Trail shoes</p><div class="cv"></div></div></main></body></html>';
  const css = top => `*{margin:0;box-sizing:border-box}html,body,.m{display:grid;grid-template-columns:minmax(0,1fr);background:#fff}.b{position:relative;display:grid;grid-template-columns:minmax(0,1fr);padding-bottom:40px}.t{height:10px;font-size:16px;line-height:24px;color:#000}.cv{position:absolute;left:0;top:${top}px;width:20px;height:20px;background:#000}`;
  const run = top => analyzeHTML(html, {name: 'P', css: css(top), viewport, accessibility: true, boxes: {'.t': {minInlineSize: 0, intrinsicBlockSize: 24}}});
  assert.deepEqual(codes(run(11), 'E_A11Y_TEXT_START_OBSCURED'), ['.t']);
  assert.deepEqual(codes(run(14), 'E_A11Y_TEXT_START_OBSCURED'), []);
});

test('text-line-obscured: a cover below a box shorter than its line still hides the first line', () => {
  // .t sits at y = 12 and is 10px tall; its first line is [12, 36]. The cover starts 4px below the box (top 26px) and
  // overlaps the line; at 36px it does not.
  const boxes = metrics.resolveBoxes({'.t': {text: {font: roboto, content: 'Save changes'}, wrap: 'nowrap'}});
  const html = '<html lang="en"><body><main class="m"><div class="b"><p class="t">Save changes</p><div class="cv"></div></div></main></body></html>';
  const css = top => `*{margin:0;box-sizing:border-box}html,body,.m{display:grid;grid-template-columns:minmax(0,1fr);background:#fff}.b{position:relative;display:grid;grid-template-columns:minmax(0,1fr);padding:12px 12px 40px}.t{height:10px;font-family:Roboto;font-size:16px;line-height:24px;font-weight:400;color:#111;white-space:nowrap}.cv{position:absolute;left:40px;top:${top}px;width:40px;height:20px;background:#000}`;
  const run = top => analyzeHTML(html, {name: 'P', css: css(top), viewport, accessibility: true, boxes});
  assert.deepEqual(codes(run(26), 'E_A11Y_TEXT_LINE_OBSCURED'), ['.t']);
  assert.deepEqual(codes(run(36), 'E_A11Y_TEXT_LINE_OBSCURED'), []);
});

test('text-collision: nowrap text past its box collides with the next box\'s text', () => {
  // "Save changes" is 98.6px wide in a 50px column: with a 10px gap it reaches into "Cancel"; with 60px it does not.
  const boxes = metrics.resolveBoxes({'.a': {text: {font: roboto, content: 'Save changes'}, wrap: 'nowrap'}, '.b': {text: {font: roboto, content: 'Cancel'}, wrap: 'nowrap'}});
  const html = '<html lang="en"><body><main class="m"><p class="a">Save changes</p><p class="b">Cancel</p></main></body></html>';
  const css = gap => `*{margin:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr);background:#fff}.m{display:grid;grid-template-columns:50px 1fr;column-gap:${gap}px;background:#fff}.a,.b{font-family:Roboto;font-size:16px;line-height:24px;font-weight:400;color:#111;white-space:nowrap}`;
  const run = gap => analyzeHTML(html, {name: 'P', css: css(gap), viewport, integrity: true, boxes});
  assert.deepEqual(codes(run(10), 'E_LAYOUT_TEXT_COLLISION'), ['.a']);
  assert.deepEqual(codes(run(60), 'E_LAYOUT_TEXT_COLLISION'), []);
});
