import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {analyzeHTML} from '../src/html.mjs';
import {loadTextMetrics} from '../src/text-node.mjs';

// An inline-flex box with no text, alone in a block: an icon button whose only item is an svg (or img) of a px
// height. Its baseline is synthesized from that item's bottom border edge (CSS Flexbox §8.5, CSS Align §9.1). The line
// is as tall as the box where the parent's strut fits above and below that baseline with room to spare (as for a box
// with text, lone-inline-level.test.mjs). Measured in Chromium, Firefox and WebKit, standards mode, Roboto 16px with
// line-heights 16, 24 and 40px, box heights 16, 24 and 44px, items 8, 20 and 30px high, align-items center, start and
// end: the 20 cases where the strut fits inside with 2px to spare agree in all three, the line as tall as the box;
// where the strut sticks out the browsers round it differently (Chromium to whole pixels, WebKit to 1/64px).
// The strut's ascent and descent come from the font file through any text measured in the parent's family.
const file = fileURLToPath(new URL('../text-metrics/fixtures/roboto-variable.ttf', import.meta.url));
const metrics = await loadTextMetrics({fonts: {Roboto: {file}}});
const font = (size, lineHeight) => ({family: 'Roboto', size, lineHeight, weight: 400});
const base = '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}body{font-family:Roboto;font-weight:400}'
  + '.p{font-size:16px;line-height:24px}.i{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;padding:0;border:0;background:#eee;color:#000;font-family:Roboto;font-size:16px;line-height:24px}svg{display:block}'
  + '.t{font-size:16px;line-height:24px}';
const label = {'.t': {text: {font: font(16, 24), content: 'Close'}, wrap: 'one-line'}};
const page = (svg = 20, after = '<p class="t">Close</p>') => `<html lang="en"><body><div class="p"><button class="i" type="button" aria-label="Close"><svg width="20" height="${svg}" aria-hidden="true"></svg></button></div>${after}</body></html>`;
const run = (css = '', {svg, after, boxes = label} = {}) =>
  analyzeHTML(page(svg, after), metrics.resolveOptions({name: 'P', css: base + css, viewport: {min: 320, max: 800, height: {min: 600, max: 900}}, boxes}));
const value = (a, vw) => Number(String(a.coefficient).split('/').reduce((p, c) => p / c)) * vw + Number(String(a.constant).split('/').reduce((p, c) => p / c));
const rect = (r, box, vw = 500) => { const s = r.sizes.find(s => s.box.startsWith(box) && s.rect && s.range.min <= vw && vw <= s.range.max); return s && ['inlineStart', 'blockStart', 'inlineSize', 'blockSize'].map(k => Math.round(value(s.rect[k], vw) * 1000) / 1000); };
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message);

test('an icon button (inline-flex, one svg) alone in a block: the block is as tall as the button', () => {
  const r = run();
  assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
  assert.deepEqual(rect(r, '.i'), [0, 0, 44, 44]);
  assert.deepEqual(rect(r, '.p'), [0, 0, 500, 44]);
  assert.deepEqual(rect(r, 'svg'), [12, 12, 20, 20]);
  assert.deepEqual(rect(r, '.t')?.[1], 44);
});

test('where the strut reaches past the synthesized baseline the line grows by amounts browsers round apart: Unknown', () => {
  // 24px box, 20px svg centred: 2px below its baseline, where the 16px/24px strut needs 6.5px.
  const low = run('.i{height:24px}');
  assert.equal(low.status, 'unknown');
  assert.ok(unknowns(low).some(m => /strut/.test(m)), JSON.stringify(unknowns(low)));
  // An 8px svg at the start: 8px above its baseline, where the strut needs 17.5px.
  assert.equal(run('.i{align-items:flex-start}', {svg: 8}).status, 'unknown');
});

test('with no text in the parent\'s font family anywhere, the strut is not known: Unknown', () => {
  const r = run('', {after: '', boxes: {}});
  assert.equal(r.status, 'unknown');
  assert.ok(unknowns(r).some(m => /strut|font/.test(m)), JSON.stringify(unknowns(r)));
});
