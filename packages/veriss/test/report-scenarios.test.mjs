import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const viewport = {min: 320, max: 800, height: {min: 600, max: 900}};
const overlay = {name: 'overlay', inlineSize: 0, blockSize: 0};
const classic = {name: 'classic', inlineSize: 15, blockSize: 15};

test('layout warnings include the scrollbar profile that triggers them', () => {
  const html = '<html lang="en"><body><div class="hero"></div><div class="tall"></div></body></html>';
  const css = '*{box-sizing:border-box;margin:0}html{overflow-y:auto}html,body{display:grid;grid-template-columns:minmax(0,1fr)}.hero{height:100px;width:100vw}.tall{height:2000px}';
  const run = scrollbars => analyzeHTML(html, {css, viewport, scrollbars});
  const warnings = report => (report.layoutWarnings ?? []).filter(w => w.code === 'W_LAYOUT_VW_SCROLLBAR');
  assert.deepEqual(warnings(run([overlay])), []);
  assert.equal(warnings(run([classic])).length, 1);
  for (const profiles of [[overlay, classic], [classic, overlay]]) {
    assert.deepEqual(warnings(run(profiles)).map(w => [w.box, w.scrollbarProfile]), [['.hero', 'classic']]);
  }
});

test('integrity warnings identify the device pixel ratios that trigger them', () => {
  const html = '<main class="frame"><div class="wide"></div></main>';
  const css = '.frame{display:grid;grid-template-columns:minmax(0,1fr);overflow:hidden}.wide{inline-size:100px;block-size:20px}@media (min-resolution:2dppx){.wide{inline-size:900px}}';
  const run = (devicePixelRatios, scrollbars) => analyzeHTML(html, {
    css, viewport, devicePixelRatios, scrollbars, integrity: true, boxes: {'.frame': {overflow: 'clip'}},
  });
  const warnings = report => report.integrity.warnings.filter(w => w.code === 'W_LAYOUT_CLIPPED');
  assert.deepEqual(warnings(run([1])), []);
  assert.equal(warnings(run([2])).length, 1);
  for (const ratios of [[1, 2], [2, 1]]) {
    assert.deepEqual(warnings(run(ratios, [overlay])).map(w => [w.box, w.devicePixelRatio, w.scrollbarProfile]),
      [['.wide', 2, 'overlay']]);
  }
});

test('accessibility warnings include findings from later device pixel ratios', () => {
  const html = '<main><p class="copy">Text</p></main>';
  const css = '*{margin:0}main{background:#fff;color:#000}p{font-size:16px;line-height:20px}@media (min-resolution:2dppx){p{font-size:11px}}';
  const run = devicePixelRatios => analyzeHTML(html, {
    css, viewport, devicePixelRatios, accessibility: true, boxes: {'.copy': {minInlineSize: 30, intrinsicBlockSize: 20}},
  });
  const warnings = report => report.accessibility.warnings.filter(w => w.code === 'W_A11Y_SMALL_TEXT');
  assert.deepEqual(warnings(run([1])), []);
  assert.equal(warnings(run([2])).length, 1);
  for (const ratios of [[1, 2], [2, 1]]) {
    assert.deepEqual(warnings(run(ratios)).map(w => [w.box, w.devicePixelRatio]), [['.copy', 2]]);
  }
});
