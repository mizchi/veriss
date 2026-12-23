// hover / any-hover / pointer / any-pointer media queries (#60), handled like the user preferences (prefers-*): the
// layout is proved for a mouse (hover: hover, pointer: fine), rules under them may only change paint, and the contrast
// rules also run for a touch screen (hover: none, pointer: coarse) when the CSS has rules for it.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const run = css => analyzeHTML('<main><p class="t">Hello</p></main>', {name: 'I', accessibility: true,
  css: `main{display:block;background:#fff}.t{display:block;margin:0;width:100px;height:20px;color:#000;font:16px/20px Arial}${css}`,
  boxes: {'.t': {minInlineSize: 40, maxInlineSize: 40, intrinsicBlockSize: 20}}, viewport: {min: 400, max: 400, height: {min: 300, max: 300}}});
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => `${d.code} ${d.message}`);

test('paint-only rules under hover and pointer media queries leave the analysis decided', () => {
  for (const query of ['(hover: hover)', '(hover: none)', '(any-hover: hover)', '(any-hover: none)', '(pointer: fine)', '(pointer: coarse)', '(any-pointer: coarse)', '(pointer: none)', '(hover: hover) and (pointer: fine)', 'screen and (any-hover: hover)']) {
    const r = run(`@media ${query}{.t{text-decoration:underline}}`);
    assert.deepEqual(unknowns(r), [], query);
    assert.equal(r.status, 'verified', query);
  }
});

test('a rule under them that changes layout stays Unknown', () => {
  const r = run('@media (hover: none){.t{padding:20px}}');
  assert.equal(r.status, 'unknown');
  assert.ok(unknowns(r).some(m => /^U_LAYOUT_QUERY .*may only change paint/.test(m)), unknowns(r).join('\n'));
});

test('an unknown value, the boolean form and a mix with a size feature stay Unknown', () => {
  for (const query of ['(hover: maybe)', '(hover)', '(min-width: 300px) and (hover: hover)']) assert.equal(run(`@media ${query}{.t{text-decoration:underline}}`).status, 'unknown', query);
});

test('the contrast rules run for a mouse and for a touch screen', () => {
  // Low contrast only on a touch screen: reported with the touch profile named.
  const touch = run('@media (pointer: coarse){.t{color:#bbb}}').diagnostics.filter(d => d.code === 'E_A11Y_CONTRAST');
  assert.equal(touch.length, 1);
  assert.match(touch[0].message, /hover: none, pointer: coarse/);
  // Only with a mouse: reported once, without it.
  const mouse = run('@media (hover: hover){.t{color:#bbb}}').diagnostics.filter(d => d.code === 'E_A11Y_CONTRAST');
  assert.equal(mouse.length, 1);
  assert.doesNotMatch(mouse[0].message, /pointer: coarse/);
  // In both: one finding, marked as holding on a touch screen too.
  const both = run('.t{color:#bbb}@media (pointer: coarse){.t{text-decoration:underline}}').diagnostics.filter(d => d.code === 'E_A11Y_CONTRAST');
  assert.equal(both.length, 1);
  assert.deepEqual(both[0].alsoUnder, ['hover: none, pointer: coarse']);
});
