// The style memo (engine.mjs memoStyle) must give each region the style computeStyle would: rem lengths resolve against
// the root font size of that region, which the root's own media rules change.
import test from 'node:test';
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
