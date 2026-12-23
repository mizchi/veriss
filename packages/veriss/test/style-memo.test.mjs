// The style memo (engine.mjs memoStyle) must give each region the style computeStyle would: rem lengths resolve against
// the root font size of that region, which the root's own media rules change.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const misfits = css => analyzeHTML('<html lang="en"><body><div class="d"></div></body></html>', {name: 'P', css, viewport: {min: 320, max: 1024}})
  .diagnostics.filter(d => d.code === 'E_LAYOUT_ITEM_SIZE').map(d => [d.range.minExact, d.range.maxExact]).sort((a, b) => Number(a[0]) - Number(b[0]));

test('a rem width follows the root font size of each region (the root grows at 600px)', () => {
  assert.deepEqual(misfits('html{font-size:10px}@media (min-width:600px){html{font-size:20px}}body{margin:0;font-size:16px}.d{width:50rem}'), [['320', '500'], ['600', '1000']]);
});

test('a rem width follows the root font size of each region (the root shrinks at 600px)', () => {
  assert.deepEqual(misfits('html{font-size:20px}@media (min-width:600px){html{font-size:10px}}body{margin:0;font-size:16px}.d{width:50rem}'), [['320', '600']]);
});

// Parents are compared by what the child's style reads of them: parents that differ only in a custom property are
// different inputs.
const heights = css => {
  const result = analyzeHTML('<html lang="en"><body><div class="a"></div></body></html>', {name: 'P', css: `*{margin:0}html,body{display:block}${css}`, viewport: {min: 320, max: 900, height: {min: 600, max: 900}}});
  assert.equal(result.status, 'verified');
  return result.sizes.filter(row => row.box === '.a').map(row => [row.range.min, row.blockSize.constant]).sort((a, b) => a[0] - b[0]);
};

test('a custom property the root sets per media condition reaches the child in each range', () => {
  assert.deepEqual(heights(':root{--h:20px}@media (min-width:600px){:root{--h:30px}}.a{display:block;height:var(--h)}'), [[320, '20'], [600, '30']]);
});

test('a custom property the root sets the same in every range gives the child one height', () => {
  assert.deepEqual(new Set(heights(':root{--h:20px}@media (min-width:600px){:root{--x:1px}}.a{display:block;height:var(--h)}').map(([, h]) => h)), new Set(['20']));
});
