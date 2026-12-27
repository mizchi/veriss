import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.ts';

// Spacing in viewport units and min() / max() / clamp(): split where the function changes its argument.
const n = v => String(v ?? 0).split('/').map(Number).reduce((a, b) => a / b);
const analyze = (css, {body = '<div class="o"><div class="a"></div><div class="b"></div></div>', min = 320, max = 1600, cover = false, safeArea} = {}) => analyzeHTML(`<html lang="en">${cover ? '<head><meta name="viewport" content="width=device-width, viewport-fit=cover"></head>' : ''}<body>${body}</body></html>`,
  {name: 'P', block: true, viewport: {min, max, height: {min: 600, max: 900}}, ...(safeArea ? {safeArea} : {}), css: `*{box-sizing:border-box}body{margin:0}.a,.b{height:20px}${css}`});
// [x, y, width, height] of a box at a viewport width (600px high).
const rect = (report, box, width) => {
  assert.notEqual(report.status, 'unknown', JSON.stringify(report.diagnostics.find(d => d.severity === 'unknown')?.message));
  const at = e => n(e.coefficient) * width + n(e.constant) + n(e.heightCoefficient) * 600;
  const row = report.sizes.find(s => s.box.endsWith(box) && (s.range.min < width || (s.range.min === width && s.range.minInclusive)) && (width < s.range.max || (width === s.range.max && s.range.maxInclusive)));
  return [row.rect.inlineStart, row.rect.blockStart, row.inlineSize, row.blockSize].map(e => +at(e).toFixed(4));
};

test('padding: clamp() is its bounds outside and a share of the viewport between', () => {
  const report = analyze('.o{padding:clamp(24px, 5vw, 64px)}');
  assert.deepEqual(rect(report, '.a', 400), [24, 24, 352, 20]);
  assert.deepEqual(rect(report, '.a', 1000), [50, 50, 900, 20]);
  assert.deepEqual(rect(report, '.o', 1000), [0, 0, 1000, 140]);
  assert.deepEqual(rect(report, '.a', 1500), [64, 64, 1372, 20]);
});

test('padding: max(), min(), calc() and viewport units, on each side', () => {
  const page = analyze('.o{padding:48px max(24px, calc((100vw - 1120px) / 2))}');
  assert.deepEqual(rect(page, '.a', 800), [24, 48, 752, 20]);
  assert.deepEqual(rect(page, '.a', 1400), [140, 48, 1120, 20]);
  assert.deepEqual(rect(analyze('.o{padding-left:5vw}'), '.a', 1000), [50, 0, 950, 20]);
  assert.deepEqual(rect(analyze('.o{padding-top:10vh}'), '.a', 1000), [0, 60, 1000, 20]);
  assert.deepEqual(rect(analyze('.o{padding-top:min(10vw, 2rem)}html{font-size:16px}'), '.a', 1000), [0, 32, 1000, 20]);
  // A negative result is 0.
  assert.deepEqual(rect(analyze('.o{padding-left:calc(100vw - 1000px)}'), '.a', 800), [0, 0, 800, 20]);
  assert.deepEqual(rect(analyze('.o{padding-left:calc(100vw - 1000px)}'), '.a', 1200), [200, 0, 1000, 20]);
});

test('gap: in a grid, a flex row and a flex column', () => {
  const grid = analyze('.o{display:grid;grid-template-columns:1fr 1fr;gap:clamp(24px, 5vw, 64px)}');
  assert.deepEqual(rect(grid, '.b', 400), [212, 0, 188, 20]);
  assert.deepEqual(rect(grid, '.b', 1000), [525, 0, 475, 20]);
  const rows = analyze('.o{display:grid;grid-template-columns:1fr;row-gap:5vw}');
  assert.deepEqual(rect(rows, '.b', 1000), [0, 70, 1000, 20]);
  assert.deepEqual(rect(analyze('.o{display:flex;gap:5vw}.a,.b{flex:1}'), '.b', 1000), [525, 0, 475, 20]);
  assert.deepEqual(rect(analyze('.o{display:flex;gap:5vw;justify-content:center}.a,.b{width:100px}'), '.b', 1000), [525, 0, 100, 20]);
  const wrapped = analyze('.o{display:flex;flex-wrap:wrap;gap:5vw}.a,.b{width:200px}');
  assert.deepEqual(rect(wrapped, '.b', 420), [0, 41, 200, 20]);
  assert.deepEqual(rect(wrapped, '.b', 1000), [250, 0, 200, 20]);
  assert.deepEqual(rect(analyze('.o{display:flex;flex-direction:column;gap:5vw}'), '.b', 1000), [0, 70, 1000, 20]);
});

test('an overflow the spacing causes is found', () => {
  const report = analyze('.o{padding:0 clamp(24px, 10vw, 200px)}.a{width:320px}', {min: 320, max: 1000});
  const error = report.diagnostics.find(d => d.code.startsWith('E_LAYOUT'));
  // 320 fits from 80% of the viewport on: 400px.
  assert.equal(error?.range.max, 400);
  // Its facts name the padding as CSS.
  const values = css => JSON.stringify(analyze(css, {max: 1000}).diagnostics.filter(d => d.code.startsWith('E_LAYOUT')));
  assert.match(values('.o{padding:0 clamp(24px, 10vw, 200px)}.a{width:320px}'), /"padding-left","value":"10vw"/);
  assert.match(values('.o{padding:0 calc(10vw + 4px)}.a{width:320px}'), /"padding-left","value":"calc\(10vw \+ 4px\)"/);
  assert.match(values('.o{padding:0 calc(100vw / 3)}.a{width:320px}'), /"padding-left","value":"calc\(100\/3 \* 1vw\)"/);
});

test('margin: decided where it is constant over the whole range, else Unknown', () => {
  const css = '.b{margin-top:clamp(24px, 5vw, 64px)}';
  assert.deepEqual(rect(analyze(css, {max: 480}), '.b', 400), [0, 44, 400, 20]);
  assert.deepEqual(rect(analyze(css, {min: 1280}), '.b', 1500), [0, 84, 1500, 20]);
  // (A margin may be negative.)
  assert.deepEqual(rect(analyze('.o{display:flex}.a,.b{width:60px}.b{margin-left:min(-5px, 1vw)}'), '.b', 400), [55, 0, 60, 20]);
  const between = analyze(css);
  assert.equal(between.status, 'unknown');
  assert.match(between.diagnostics.find(d => d.severity === 'unknown').message, /margin-top.*varies with the viewport/);
});

test('what cannot be resolved stays Unknown', () => {
  for (const css of ['.o{padding:max(24px, calc((100% - 1120px) / 2))}', '.o{padding:5%}', '.o{padding:clamp(1, 5vw, 64px)}', '.o{padding:max(0, 5vw)}', '.o{padding:max(1, 2)}', '.o{padding:max(0, 0)}', '.o{padding:calc(16px + env(titlebar-area-height))}', '.o{padding:calc(16px + env(safe-area-inset-bottom, 5%))}',
    '.o{display:flex}.a{padding:5vw;flex:1}']) assert.equal(analyze(css).status, 'unknown', css);
});

test('a negative vmin or vmax term takes the same side of the viewport as a positive one', () => {
  // At 1000 x 600: 4vmin is 24px and 4vmax is 40px, whatever the sign.
  for (const [length, px] of [['100px - 4vmin', 76], ['100px + -4vmin', 76], ['100px - 4vmax', 60], ['100px + -4vmax', 60]]) {
    assert.deepEqual(rect(analyze(`.o{padding-left:calc(${length})}`), '.a', 1000), [px, 0, 1000 - px, 20], length);
    assert.equal(rect(analyze(`.a{width:calc(${length})}`), '.a', 1000)[2], px, length);
  }
});

test('an invalid declaration is not laid out: a bare negative length, or the form the engine writes itself', () => {
  const grid = '.o{display:grid;grid-template-columns:1fr 1fr;';
  for (const css of ['.o{padding-left:40px;padding-left:-5vw}', '.o{padding:40px;padding:1px -5vw}', `${grid}gap:12px;gap:-5vw}`, `${grid}column-gap:12px;column-gap:-5vw}`, `${grid}row-gap:-1vh}`,
    `${grid}column-gap:12px;column-gap:linear-length(1/20,0/1,0/1)}`, `${grid}--g:linear-length(1/20,0/1,0/1);column-gap:var(--g)}`, '.o{padding-left:linear-length(1/20,0/1,0/1)}']) assert.equal(analyze(css).status, 'unknown', css);
  // (The result of a function is valid and clamps at 0.)
  assert.deepEqual(rect(analyze('.o{padding-left:40px;padding-left:calc(-5vw)}'), '.a', 1000), [0, 0, 1000, 20]);
  assert.deepEqual(rect(analyze(`${grid}column-gap:clamp(4px, 5vw, 90px)}`), '.b', 1000), [525, 0, 475, 20]);
});

test('spacing of the root element resolves rem against its own font size, in each range', () => {
  assert.deepEqual(rect(analyze('html{font-size:16px;padding-left:calc(1rem + 1vw)}'), '.a', 1000), [26, 0, 974, 20]);
  const report = analyze('html{font-size:16px;padding-left:calc(1rem + 1vw)}@media (min-width:800px){html{font-size:20px}}');
  assert.deepEqual(rect(report, '.a', 500), [21, 0, 479, 20]);
  assert.deepEqual(rect(report, '.a', 1000), [30, 0, 970, 20]);
});

test('env(safe-area-inset-*) inside a function: the declared inset, 0 without viewport-fit=cover, else Unknown', () => {
  const css = '.o{padding:16px 16px calc(64px + 32px + env(safe-area-inset-bottom))}', height = (report) => rect(report, '.o', 400)[3];
  assert.equal(height(analyze(css)), 152);
  assert.equal(height(analyze(css, {safeArea: {bottom: 34}})), 152);
  assert.equal(height(analyze(css, {cover: true, safeArea: {bottom: 34}})), 186);
  assert.equal(height(analyze(css, {cover: true, safeArea: {top: 47}})), 152);
  const undeclared = analyze(css, {cover: true});
  assert.equal(undeclared.status, 'unknown');
  assert.match(undeclared.diagnostics.find(d => d.severity === 'unknown').message, /padding-bottom.*declare the safeArea option/);
  // With a fallback (unused: every browser defines the insets), inside other functions, beside viewport units, in a gap and a height.
  const area = {cover: true, safeArea: {bottom: 34, left: 20}};
  assert.equal(height(analyze('.o{padding-bottom:calc(10px + env(safe-area-inset-bottom, 0px))}', area)), 84);
  assert.equal(height(analyze('.o{padding-bottom:max(16px, calc(env(safe-area-inset-bottom) - 10px))}', area)), 64);
  assert.equal(height(analyze('.o{padding-bottom:calc(5vw + env(safe-area-inset-bottom))}', area)), 94);
  assert.deepEqual(rect(analyze('.o{display:grid;grid-template-columns:1fr 1fr;column-gap:calc(4px + env(safe-area-inset-left))}', area), '.b', 400), [212, 0, 188, 20]);
  assert.equal(height(analyze('.o{height:calc(56px + env(safe-area-inset-bottom))}', area)), 90);
  assert.equal(height(analyze('.o{min-height:calc(56px + env(safe-area-inset-bottom))}', area)), 90);
});
