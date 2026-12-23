import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// #12: the occlusion pass skips the exact (rational) overlap of a target and a cover whose bounds, over the viewport
// range, leave a gap (in doubles, with a margin for their rounding). These pin the skip down at its edges: a cover that
// touches the target does not cover it, one that overlaps it by a fraction of a pixel does, and one that moves with the
// viewport covers it in exactly the part of the range where it overlaps it.
const run = left => analyzeHTML('<html lang="en"><body><button class="go" aria-label="Go"></button><div class="cover"></div></body></html>', {
  name: 'P', accessibility: true, viewport: {min: 300, max: 600, height: {min: 400, max: 400}},
  css: `body{margin:0}.go{display:block;width:44px;height:44px;background:#246;border:0;padding:0}.cover{position:fixed;top:0;left:${left};width:44px;height:44px;background:#333}`});
const occluded = report => report.diagnostics.filter(d => d.code === 'E_A11Y_OCCLUDED');

test('a cover that only touches the target does not occlude it', () => {
  assert.deepEqual(occluded(run('44px')), []);
});

test('a cover that overlaps the target by a fraction of a pixel occludes it', () => {
  assert.equal(occluded(run('43.9px')).length, 1);
  assert.equal(occluded(run('43.9999999px')).length, 1);
});

test('a cover that moves with the viewport occludes the target where it overlaps it, and only there', () => {
  // The cover's left edge is at 50% - 200px: it meets the button (-44 < x < 44) between 312px and 488px viewports.
  const [d] = occluded(run('50%;margin-left:-200px'));
  assert.ok(d, 'occluded somewhere in the range');
  assert.deepEqual([d.range.minExact, d.range.maxExact, d.range.minInclusive, d.range.maxInclusive], ['312', '488', false, false]);
  // At 50% - 100px it is past the button in the whole range: nothing.
  assert.deepEqual(occluded(run('50%;margin-left:-100px')), []);
});
