import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// A grid item with an auto width and an inline auto margin is shrink-to-fit in its area: fit-content
// min(max-content, max(min-content, area)), then max-width, then min-width (min wins). The auto margins take the room
// left of that width, and none of it when it is negative (the item starts at the area's start). Measured in
// Chromium, Firefox and WebKit (e2e/layout-grid-auto-margins.spec.mjs).
// The content (as in fit-content-width.test.mjs): a wrapping row of three 60px items in padding 0 8px and a 1px
// border: min-content 78px, max-content 208px.
const base = '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}.w{display:flex;flex-wrap:wrap;column-gap:5px}.w i{display:block;width:60px;height:2px}.f{border:1px solid red;padding:0 8px}.s{display:grid}';
const inner = '<div class="f"><div class="w"><i></i><i></i><i></i></div></div>';
const run = (css, min = 50) => analyzeHTML(`<html lang="en"><body><div class="s">${inner}</div></body></html>`, {name: 'P', css: base + css, viewport: {min, max: 800, height: {min: 600, max: 900}}});
const value = (a, vw) => Number(String(a.coefficient).split('/').reduce((p, c) => p / c)) * vw + Number(String(a.constant).split('/').reduce((p, c) => p / c));
const rect = (r, vw) => { const s = r.sizes.find(s => s.box === '.f' && s.rect && s.range.min <= vw && vw <= s.range.max); return s && [value(s.rect.inlineStart, vw), value(s.rect.inlineSize, vw)]; };
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message);

for (const [name, css, expected] of [
  ['margin: 0 auto', '.f{margin:0 auto}', {500: [146, 208], 150: [0, 150], 50: [0, 78]}],
  ['margin-left: auto', '.f{margin-left:auto}', {500: [292, 208], 150: [0, 150], 50: [0, 78]}],
  ['margin-right: auto', '.f{margin-right:auto}', {500: [0, 208], 150: [0, 150], 50: [0, 78]}],
  ['margin-left: auto, margin-right: 10px', '.f{margin-left:auto;margin-right:10px}', {500: [282, 208], 150: [0, 140], 50: [0, 78]}],
  ['margin: 0 auto, max-width: 150px', '.f{margin:0 auto;max-width:150px}', {500: [175, 150], 150: [0, 150], 100: [0, 100], 50: [0, 78]}],
  ['margin: 0 auto, max-width: 50px', '.f{margin:0 auto;max-width:50px}', {500: [225, 50], 150: [50, 50], 100: [25, 50], 50: [0, 50]}],
  ['margin: 0 auto, min-width: 120px', '.f{margin:0 auto;min-width:120px}', {500: [146, 208], 150: [0, 150], 100: [0, 120], 50: [0, 120]}],
]) test(`a grid item with an auto width and ${name} is shrink-to-fit in its area`, () => {
  const r = run(css);
  assert.notEqual(r.status, 'unknown', JSON.stringify(unknowns(r)));
  for (const [vw, at] of Object.entries(expected)) assert.deepEqual(rect(r, Number(vw)), at, `${name} at ${vw}px`);
});

// A math width (the page container min(100% - 2 * gutter, max)) takes the free space of its area the same way, piece by
// piece (measured in Chromium, Firefox and WebKit). In a minmax(0, 1fr) column: the minimum of an implicit column
// with such an item is not modeled.
for (const [name, css, expected] of [
  ['min(100% - 40px, 300px)', '.f{width:min(100% - 40px,300px);margin:0 auto}', {800: [250, 300], 500: [100, 300], 300: [20, 260], 150: [20, 110]}],
  ['min(100% - 2 * clamp(10px, 4vw, 30px), 300px)', '.f{width:min(100% - 2 * clamp(10px, 4vw, 30px), 300px);margin-inline:auto}', {800: [250, 300], 500: [100, 300], 300: [12, 276], 150: [10, 130]}],
  ['calc(50% + 10px), margin-left: auto', '.f{width:calc(50% + 10px);margin-left:auto}', {800: [390, 410], 500: [240, 260], 300: [140, 160], 150: [65, 85]}],
]) test(`a grid item with width: ${name} and auto margins`, () => {
  const r = run('.s{grid-template-columns:minmax(0,1fr)}' + css, 150);
  assert.notEqual(r.status, 'unknown', JSON.stringify(unknowns(r)));
  for (const [vw, at] of Object.entries(expected)) assert.deepEqual(rect(r, Number(vw)), at, `${name} at ${vw}px`);
});

// A percentage or math width with px bounds: the width clamped by max-width, then min-width, piece by piece (the page
// container width: 100%; max-width: 1120px; margin-inline: auto; measured in Chromium, Firefox and WebKit).
for (const [name, css, expected] of [
  ['width: 100%, max-width: 300px', '.f{width:100%;max-width:300px;margin-inline:auto}', {800: [250, 300], 500: [100, 300], 300: [0, 300], 150: [0, 150]}],
  ['width: calc(100% - 20px), min-width: 200px', '.f{width:calc(100% - 20px);min-width:200px;margin-left:auto}', {800: [20, 780], 500: [20, 480], 300: [20, 280], 150: [0, 200]}],
  ['width: 50%, max-width: 300px, min-width: 120px', '.f{width:50%;max-width:300px;min-width:120px;margin:0 auto}', {800: [250, 300], 500: [125, 250], 300: [75, 150], 150: [15, 120]}],
]) test(`a grid item with ${name} and auto margins`, () => {
  const r = analyzeHTML('<html lang="en"><body><div class="s"><div class="f"></div></div></body></html>', {name: 'P', css: base + '.s{grid-template-columns:minmax(0,1fr)}.f{height:4px;padding:0 16px;border:0}' + css, viewport: {min: 150, max: 800, height: {min: 600, max: 900}}});
  assert.notEqual(r.status, 'unknown', JSON.stringify(unknowns(r)));
  for (const [vw, at] of Object.entries(expected)) assert.deepEqual(rect(r, Number(vw)), at, `${name} at ${vw}px`);
  for (const bad of ['.f{max-width:50%}', '.f{min-width:10em}', '.f{box-sizing:content-box}'])
    assert.equal(analyzeHTML('<html lang="en"><body><div class="s"><div class="f"></div></div></body></html>', {name: 'P', css: base + '.s{grid-template-columns:minmax(0,1fr)}.f{height:4px;padding:0 16px;border:0}' + css + bad, viewport: {min: 150, max: 800, height: {min: 600, max: 900}}}).status, 'unknown', bad);
});

test('auto margins on a shrink-to-fit grid item that fits are verified; one wider than the viewport is violated', () => {
  assert.equal(run('.f{margin:0 auto}', 100).status, 'verified');
  assert.equal(run('.f{margin:0 auto}.w i{flex:none}.w{flex-wrap:nowrap}', 100).status, 'violated');
});

test('auto margins on a shrink-to-fit grid item stay Unknown where its width is not modeled', () => {
  // (In a minmax(0, 1fr) column, so that the column's minimum does not stop the analysis first.)
  for (const css of [
    '.s{direction:rtl}.f{margin:0 auto}',
    '.f{margin:0 auto;max-width:50%}',
    '.f{margin:0 auto;min-width:10%}',
    '.f{margin:0 auto;aspect-ratio:2/1}',
  ]) {
    const r = run('.s{grid-template-columns:minmax(0,1fr)}' + css, 300);
    assert.equal(r.status, 'unknown', css);
    assert.match(unknowns(r)[0], /auto margins on a grid item/, css);
  }
  // Content whose width is not known: text with no max-content contract.
  const text = analyzeHTML('<html lang="en"><body><div class="s"><div class="f">Some text</div></div></body></html>', {name: 'P', css: base + '.s{grid-template-columns:minmax(0,1fr)}.f{margin:0 auto}', viewport: {min: 300, max: 800, height: {min: 600, max: 900}}});
  assert.equal(text.status, 'unknown');
  assert.match(unknowns(text)[0], /shrink-to-fit/);
});
