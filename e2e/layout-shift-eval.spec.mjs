// tools/shift-eval in Chromium (the only engine with layout-shift entries): fixed hover cases with a known outcome, so
// the measurement (moved boxes, score, a hover the pointer keeps) and the comparison stay what the evaluation loop relies
// on. The generated sweep is run by hand (node tools/shift-eval/run.mjs); see .claude/skills/evaluating-shift-predictions.
import {test, expect} from '@playwright/test';
import {evaluate} from '../tools/shift-eval/run.mjs';

const html = '<html lang="en"><body><main class="m"><div class="a"></div><div class="t"></div><div class="b"></div></main></body></html>';
const base = '*{margin:0;box-sizing:border-box}html,body,.m{display:block}.m>div{height:40px;background:#99a}';
const one = (css, size = {width: 390, height: 700}) => ({html, css: base + css, ...size, target: '.t'});

test('shift-eval: a hover that pushes the boxes below agrees with the prediction; controls move nothing', async ({page, browserName}) => {
  test.skip(browserName !== 'chromium', 'layout-shift entries are Chromium only');
  const [grow, paint, transform] = await evaluate([one('.t:hover{height:60px}'), one('.t:hover{background:red}'), one('.t:hover{transform:translateY(8px)}')], {page});
  // .b (P/0/0/2) moves down by 20px; the hovered box itself keeps its place.
  expect(grow.measurement.moved).toEqual(['P/0/0/2']);
  expect(grow.measurement.score).toBeGreaterThan(0);
  expect(grow.verdict).toBe('ok');
  expect(grow.prediction.scoreBound).toBeGreaterThanOrEqual(grow.measurement.score);
  for (const control of [paint, transform]) {
    expect(control.measurement.moved).toEqual([]);
    expect(control.measurement.score).toBe(0);
  }
  expect(paint.verdict).toBe('ok');
});

test('shift-eval: a box that moves from under the pointer loses the hover, and the case is unstable', async ({page, browserName}) => {
  test.skip(browserName !== 'chromium', 'layout-shift entries are Chromium only');
  // The pointer is at the box's centre (20px down); a 30px margin moves the box away from it.
  const [row] = await evaluate([one('.t:hover{margin-top:30px}')], {page});
  expect(row.measurement.held).toBe(false);
  expect(row.verdict).toBe('unstable');
});
