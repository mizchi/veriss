import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {analyzeHTML} from '../src/html.mjs';
import {loadTextMetrics} from '../src/text-node.mjs';

// A block whose only content is one inline-level box, placed on its line by text-align (checklist I22): center, right
// and end (ltr) move the box by that share of the line's free space, and a box wider than the line is start-aligned
// (CSS Text 3 §6.1; measured in Chromium, Firefox and WebKit). An inline-block whose only child is a block of text
// takes its baseline from that text's last line.
const file = fileURLToPath(new URL('../text-metrics/fixtures/roboto-variable.ttf', import.meta.url));
const metrics = await loadTextMetrics({fonts: {Roboto: {file}}});
const font = (size, lineHeight) => ({family: 'Roboto', size, lineHeight, weight: 400});
const base = '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}body{font-family:Roboto;font-weight:400}'
  + '.p{font-size:16px;line-height:24px}.c{font-size:14px;line-height:20px;padding:6px 12px;border:1px solid #000}';
const page = inner => `<html lang="en"><body><div class="p">${inner}</div><div class="n"></div></body></html>`;
const text = {text: {font: font(14, 20), content: 'Save'}, wrap: 'one-line'};
const run = (css, inner = '<div class="c">Save</div>', boxes = {'.c': text}, options = {}) =>
  analyzeHTML(page(inner), metrics.resolveOptions({name: 'P', css: base + css, viewport: {min: 320, max: 800, height: {min: 600, max: 900}}, boxes, ...options}));
const value = (a, vw) => Number(String(a.coefficient).split('/').reduce((p, c) => p / c)) * vw + Number(String(a.constant).split('/').reduce((p, c) => p / c));
const rect = (r, box, vw) => { const s = r.sizes.find(s => s.box === box && s.rect && s.range.min <= vw && vw <= s.range.max); return s && ['inlineStart', 'blockStart', 'inlineSize', 'blockSize'].map(k => Math.round(value(s.rect[k], vw) * 1e6) / 1e6); };
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message);
const round = v => Math.round(v * 1e6) / 1e6;
const save = metrics.resolveBoxes({x: text}).x.minInlineSize + 26;

for (const [align, share] of [['right', 1], ['end', 1], ['center', 0.5]])
  test(`text-align: ${align} moves an inline-block button by ${share} of the free space`, () => {
    const r = run(`.p{text-align:${align}}.c{display:inline-block}`);
    assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
    for (const vw of [320, 500, 800]) assert.deepEqual(rect(r, '.c', vw), [round((vw - save) * share), 0, save, 34], `${vw}`);
    assert.deepEqual(rect(r, '.p', 500), [0, 0, 500, 34]);
  });

test('text-align: right with an inline-flex box', () => {
  const r = run('.p{text-align:right}.c{display:inline-flex;align-items:center;height:34px;padding:0 12px}.c span{display:block}', '<div class="c"><span class="t">Save</span></div>', {'.t': text});
  assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
  assert.deepEqual(rect(r, '.c', 500), [round(500 - save), 0, save, 34]);
});

// A box wider than its line starts at the start edge (all three browsers): it overflows at the end, as in block flow.
test('a box wider than the line is start-aligned and overflows (violated)', () => {
  const r = run('.p{text-align:right}.c{display:inline-block;width:400px}');
  assert.equal(r.status, 'violated', JSON.stringify(unknowns(r)));
  assert.deepEqual(rect(r, '.c', 320), [0, 0, 400, 34]);
  assert.deepEqual(rect(r, '.c', 500), [100, 0, 400, 34]);
  const fits = run('.p{text-align:center}.c{display:inline-block;width:300px}');
  assert.equal(fits.status, 'verified', JSON.stringify(unknowns(fits)));
  assert.deepEqual(rect(fits, '.c', 500), [100, 0, 300, 34]);
});

// Horizontal margins with center or right are placed differently by the line (its margin box is aligned, then start-
// aligned past the edge) than by auto margins: Unknown. So are rtl and text-align: justify.
test('text-align center or right with horizontal margins, rtl or justify stays Unknown', () => {
  for (const css of ['.p{text-align:center}.c{margin:0 10px 0 30px}', '.p{text-align:right}.c{margin-right:8px}', '.p{text-align:right;direction:rtl}', '.p{text-align:justify}'])
    assert.equal(run(`.c{display:inline-block}${css}`).status, 'unknown', css);
});

// An inline-block holding one block of text (a div around a paragraph): its baseline is that text's last line.
test('an inline-block whose only child is a block of text', () => {
  const r = run('.p{text-align:right}.c{display:inline-block}.t{display:block}', '<div class="c"><p class="t">Save</p></div>', {'.t': text});
  assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
  assert.deepEqual(rect(r, '.c', 500), [round(500 - save), 0, save, 34]);
  assert.deepEqual(rect(r, '.n', 500)?.[1], 34);
  // A child that clips its text (overflow: hidden, an ellipsis) still sets the baseline with its text.
  const clipped = run('.c{display:inline-block}.t{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}', '<div class="c"><p class="t">Save</p></div>', {'.t': {...text, wrap: 'nowrap'}});
  assert.equal(clipped.status, 'verified', JSON.stringify(unknowns(clipped)));
  assert.deepEqual(rect(clipped, '.p', 500), [0, 0, 500, 34]);
  // Two lines: the last one sets the baseline; the room above it only grows.
  const two = run('.c{display:inline-block;width:60px}.t{display:block}', '<div class="c"><p class="t">Save it</p></div>', {'.t': {text: {font: font(14, 20), content: 'Save it'}, wrap: 'normal'}});
  assert.equal(two.status, 'verified', JSON.stringify(unknowns(two)));
  assert.deepEqual(rect(two, '.c', 500), [0, 0, 60, 54]);
});

test('an inline-block whose text child clips, has margins or is not alone stays Unknown', () => {
  for (const [css, inner] of [
    ['.t{overflow:auto}', '<div class="c"><p class="t">Save</p></div>'],
    ['.t{margin-bottom:4px}', '<div class="c"><p class="t">Save</p></div>'],
    ['', '<div class="c"><p class="t">Save</p><p class="t">Save</p></div>'],
  ]) assert.equal(run(`.c{display:inline-block}.t{display:block}${css}`, inner, {'.t': text}).status, 'unknown', css + inner);
});
