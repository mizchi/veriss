import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// width: fit-content = min(max-content, max(min-content, available)) (CSS Sizing 3 §3.2), then max-width, then
// min-width (min wins): on a block in block flow with px bounds, on a column flex item (not stretched: a width that is
// not auto), and on an absolute box with an auto inset (where an auto width is the same shrink-to-fit width).
// The content (as in intrinsic-width-keywords.test.mjs): a wrapping row of three 60px items in padding 0 8px and a 1px
// border: min-content 78px, max-content 208px.
const base = '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}.w{display:flex;flex-wrap:wrap;column-gap:5px}.w i{display:block;width:60px;height:2px}.f{border:1px solid red;padding:0 8px}';
const inner = '<div class="f"><div class="w"><i></i><i></i><i></i></div></div>';
const run = (css, outer = 's', min = 50) => analyzeHTML(`<html lang="en"><body><div class="${outer}">${inner}</div></body></html>`, {name: 'P', css: base + css, viewport: {min, max: 800, height: {min: 600, max: 900}}});
const value = (a, vw) => Number(String(a.coefficient).split('/').reduce((p, c) => p / c)) * vw + Number(String(a.constant).split('/').reduce((p, c) => p / c));
const rect = (r, vw) => { const s = r.sizes.find(s => s.box === '.f' && s.rect && s.range.min <= vw && vw <= s.range.max); return s && [value(s.rect.inlineStart, vw), value(s.rect.inlineSize, vw)]; };
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message);

for (const [name, css, expected] of [
  ['fit-content, max-width 150px', '.f{width:fit-content;max-width:150px}', {500: [0, 150], 120: [0, 120], 50: [0, 78]}],
  ['fit-content, max-width 130px content-box', '.f{width:fit-content;max-width:130px;box-sizing:content-box}', {500: [0, 148], 120: [0, 120], 50: [0, 78]}],
  ['fit-content, min-width 120px', '.f{width:fit-content;min-width:120px}', {500: [0, 208], 150: [0, 150], 50: [0, 120]}],
  ['fit-content, min-width 120px and max-width 180px', '.f{width:fit-content;min-width:120px;max-width:180px}', {500: [0, 180], 150: [0, 150], 50: [0, 120]}],
  ['fit-content, max-width below the min-content', '.f{width:fit-content;max-width:50px}', {500: [0, 50], 50: [0, 50]}],
  ['fit-content, min-width above the max-width', '.f{width:fit-content;min-width:200px;max-width:100px}', {500: [0, 200], 50: [0, 200]}],
  ['min-content, max-width 60px', '.f{width:min-content;max-width:60px}', {500: [0, 60], 50: [0, 60]}],
  ['max-content, min-width 300px', '.f{width:max-content;min-width:300px}', {500: [0, 300], 50: [0, 300]}],
]) test(`${name} on a block in block flow`, () => {
  const r = run(css);
  assert.notEqual(r.status, 'unknown', JSON.stringify(unknowns(r)));
  for (const [vw, at] of Object.entries(expected)) assert.deepEqual(rect(r, Number(vw)), at, `${name} at ${vw}px`);
});

test('fit-content that fits its container is verified; a max-width below the content overflows it (violated)', () => {
  const fits = run('.f{width:fit-content;max-width:150px}', 's', 100);
  assert.equal(fits.status, 'verified', JSON.stringify(unknowns(fits)));
  const narrow = run('.f{width:fit-content;max-width:50px}.w i{flex:none}', 's', 100);
  assert.equal(narrow.status, 'violated', JSON.stringify(unknowns(narrow)));
});

test('a column flex item with width: fit-content is not stretched', () => {
  const r = run('.s{display:flex;flex-direction:column}.f{width:fit-content}');
  assert.notEqual(r.status, 'unknown', JSON.stringify(unknowns(r)));
  for (const [vw, at] of Object.entries({500: [0, 208], 150: [0, 150], 50: [0, 78]})) assert.deepEqual(rect(r, Number(vw)), at, `${vw}`);
  const centred = run('.s{display:flex;flex-direction:column;align-items:center}.f{width:fit-content;max-width:180px}', 's', 100);
  assert.equal(centred.status, 'verified', JSON.stringify(unknowns(centred)));
  for (const [vw, at] of Object.entries({500: [160, 180], 150: [0, 150], 100: [0, 100]})) assert.deepEqual(rect(centred, Number(vw)), at, `${vw}`);
});

test('an absolute box with width: fit-content and an auto inset', () => {
  const r = run('.s{position:relative;height:40px}.f{position:absolute;top:0;left:10px;width:fit-content}', 's', 300);
  assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
  assert.deepEqual(rect(r, 500), [10, 208]);
});

test('fit-content forms that are not modeled stay Unknown', () => {
  for (const css of ['.f{width:fit-content;max-width:50%}', '.f{width:fit-content(200px)}', '.f{max-width:fit-content}', '.f{width:fit-content;max-width:150px;margin:0 auto}'])
    assert.equal(run(css, 's', 300).status, 'unknown', css);
  // Both insets set: an auto width would stretch, fit-content does not.
  assert.equal(run('.s{position:relative;height:40px}.f{position:absolute;top:0;left:0;right:0;width:fit-content}', 's', 300).status, 'unknown');
  // A grid item's fit-content width in a bare fr column.
  assert.equal(run('.s{display:grid;grid-template-columns:1fr}.f{width:fit-content}', 's', 300).status, 'unknown');
});
