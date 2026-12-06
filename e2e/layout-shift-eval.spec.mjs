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

test('shift-eval: the measurement takes any markup, a selector list and a delayed transition', async ({page, browserName}) => {
  test.skip(browserName !== 'chromium', 'layout-shift entries are Chromium only');
  // Uppercase tags (the stylesheet still applies), a target named by a selector list whose second part matches nothing,
  // and a transition that starts 300 ms after the hover: .b moves 20px once it has run.
  const upper = '<HTML lang="en"><BODY><MAIN class="m"><DIV class="a"></DIV><DIV class="t"></DIV><DIV class="b"></DIV></MAIN></BODY></HTML>';
  const [row] = await evaluate([{html: upper, css: base + '.t{transition:height .1s linear .3s}.t:hover{height:60px}', width: 390, height: 700, target: '.t, .missing'}], {page});
  expect(row.measurement.held).toBe(true);
  expect(row.measurement.moved).toEqual(['P/0/0/2']);
  expect(row.measurement.score).toBeGreaterThan(0);
});

test('shift-eval: a target under the resting pointer is measured from its unhovered layout', async ({page, browserName}) => {
  test.skip(browserName !== 'chromium', 'layout-shift entries are Chromium only');
  // The target fills the bottom-right corner, where the pointer rests before the page loads.
  const css = '*{margin:0;box-sizing:border-box}html,body,.m{display:block}.m>div{height:40px}.t{height:660px}.t:hover{height:680px}';
  const [row] = await evaluate([{html: '<html lang="en"><body><main class="m"><div class="a"></div><div class="t"></div><div class="b"></div></main></body></html>', css, width: 390, height: 700, target: '.t'}], {page});
  expect(row.measurement.moved).toEqual(['P/0/0/2']);
});

test('shift-eval: an animation that steps twice per iteration stays within the window bound; a transform moves nothing', async ({page, browserName}) => {
  test.skip(browserName !== 'chromium', 'layout-shift entries are Chromium only');
  test.setTimeout(60_000);
  const html = '<html lang="en"><body><main class="m"><div class="t"></div><div class="b"></div></main></body></html>';
  const css = keyframes => '*{margin:0;box-sizing:border-box}html,body,.m{display:block}.m>div{width:300px;height:40px;background:#99a}'
    + `@keyframes k{${keyframes}}.t{animation:k 1s steps(2,jump-none) 0s infinite normal none}`;
  const one = keyframes => ({kind: 'animation', html, css: css(keyframes), width: 390, height: 700, target: '.t', duration: 1, count: 'infinite', delay: 0});
  const [steps, transform] = await evaluate([one('from{height:40px}to{height:80px}'), one('from{transform:none}to{transform:translateY(40px)}')], {page});
  // .b jumps 40px twice per iteration and a session window holds about 10 jumps (the bound used to count 9).
  expect(steps.measurement.moved).toEqual(['P/0/0/1']);
  expect(steps.measurement.score).toBeGreaterThan(0.04);
  expect(steps.verdict).toBe('ok');
  expect(transform.measurement.score).toBe(0);
  expect(transform.verdict).toBe('ok');
});

test('shift-eval: an animation case in uppercase markup is measured with its stylesheet', async ({page, browserName}) => {
  test.skip(browserName !== 'chromium', 'layout-shift entries are Chromium only');
  const html = '<!DOCTYPE html><HTML lang="en"><BODY><MAIN class="m"><DIV class="t"></DIV><DIV class="b"></DIV></MAIN></BODY></HTML>';
  const css = '*{margin:0;box-sizing:border-box}html,body,.m{display:block}.m>div{width:300px;height:40px;background:#99a}@keyframes k{from{height:40px}to{height:80px}}.t{animation:k .5s steps(2,jump-none) 0s 2 normal none}';
  const [row] = await evaluate([{kind: 'animation', html, css, width: 390, height: 700, target: '.t', duration: 0.5, count: '2', delay: 0}], {page});
  expect(row.measurement.moved).toEqual(['P/0/0/1']);
  expect(row.verdict).toBe('ok');
});
