import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// An absolute box with no insets on an axis sits at its static position. In a block container, before any in-flow box,
// that is the container's content edge — also when the containing block is an ancestor further up or the initial
// containing block (checklist I43). Measured in Chromium, Firefox and WebKit: first in a static body with the default
// 8px margin → (8, 8); a static parent with margin 5px 0 0 7px, padding 10px 3px, border 2px → (12, 17); a static
// parent with padding 4px inside a relative box with margin-left 40px and padding 6px → (50, 10). It moves with the
// parent's align-content (center: 45 in a 100px parent with 10px of content) and, for a box that was inline-level, with
// text-align: those stay Unknown here, as does a box after an in-flow box (where the flow above it decides).
const run = (body, css) => analyzeHTML(`<html lang="en"><body>${body}</body></html>`, {name: 'P', css: `html{display:block}.a{position:absolute;width:30px;height:10px}${css}`, viewport: {min: 320, max: 800, height: {min: 600, max: 900}}});
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => `${d.code} ${d.message}`);

for (const [name, body, css, expected] of [
  ['first in a static body, the initial containing block', '<div class="a"></div><div class="n"></div>', 'body{display:block;margin:8px}.n{height:5px}', [8, 8]],
  ['in a static parent with margin, padding and border', '<div class="p"><div class="a"></div><div class="n"></div></div>', 'body{display:block;margin:0}.p{display:block;margin:5px 0 0 7px;padding:10px 3px;border:2px solid}.n{height:5px}', [12, 17]],
  // (A positioned ancestor of auto height as the containing block is Unknown for its height, not for this.)
  ['in a static parent inside a positioned grandparent of known height', '<div class="g"><div class="p"><div class="a"></div></div></div>', 'body{display:block;margin:0}.g{display:block;position:relative;margin-left:40px;padding:6px;height:50px}.p{display:block;padding:4px}', [50, 10]],
]) test(`the static position of an absolute box first in a block container: ${name}`, () => {
  const r = run(body, css);
  assert.deepEqual(unknowns(r), []);
  assert.deepEqual(where(r, '.a'), expected);
});

for (const [name, body, css] of [
  ['after an in-flow box', '<div class="p"><div class="n"></div><div class="a"></div></div>', 'body{display:block;margin:0}.p{display:block}.n{height:5px}'],
  ['in a parent with align-content: center', '<div class="p"><div class="a"></div><div class="n"></div></div>', 'body{display:block;margin:0}.p{display:block;height:100px;align-content:center}.n{height:10px}'],
  ['a box that was inline-level (text-align moves it)', '<div class="p"><div class="a i"></div></div>', 'body{display:block;margin:0}.p{display:block;text-align:center}.i{display:inline-block}'],
]) test(`the static position stays Unknown: ${name}`, () => {
  assert.ok(unknowns(run(body, css)).some(u => /static position/.test(u)), unknowns(run(body, css)).join('\n'));
});

// A box's border-box start (page coordinates) at a 500px wide, 600px tall viewport.
function where(r, label) {
  const n = t => { const [a, b = '1'] = String(t ?? '0').split('/'); return Number(a) / Number(b); };
  const s = r.sizes.find(s => s.box === label && s.rect);
  if (!s) return undefined;
  const v = x => n(x.constant) + 500 * n(x.coefficient) + 600 * n(x.heightCoefficient);
  return [v(s.rect.inlineStart), v(s.rect.blockStart)];
}
