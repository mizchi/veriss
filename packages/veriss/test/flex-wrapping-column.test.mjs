import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.ts';

// flex-direction: column with flex-wrap: wrap. A column breaks only against a height: with none it is one line.
const n = v => String(v ?? 0).split('/').map(Number).reduce((a, b) => a / b);
const analyze = css => analyzeHTML('<html lang="en"><body><div class="o"><div class="f"><div class="a"></div><div class="b"></div></div></div></body></html>', {name: 'P', block: true, viewport: {min: 200, max: 800, height: {min: 600, max: 600}},
  css: `*{margin:0;box-sizing:border-box}.f{display:flex;flex-direction:column;flex-wrap:wrap;gap:5px}.a{width:40px;height:20px}.b{height:30px}${css}`});
const rect = (report, box) => { const r = report.sizes.find(s => s.box.endsWith(box)); return [r.rect.inlineStart, r.rect.blockStart, r.inlineSize, r.blockSize].map(e => n(e.coefficient) * 800 + n(e.constant)); };

test('with no height it lays out as a column that does not wrap', () => {
  for (const css of ['', 'body{height:500px}', '.f{align-content:stretch;align-items:center}', '.o{display:grid;grid-template-columns:1fr}', '.o{display:flex;flex-direction:column}']) {
    const wrapping = analyze(css), plain = analyze(`${css}.f{flex-wrap:nowrap}`);
    assert.equal(wrapping.status, 'verified', `${css} ${JSON.stringify(wrapping.diagnostics)}`);
    for (const box of ['.f', '.a', '.b']) assert.deepEqual(rect(wrapping, box), rect(plain, box), css + box);
  }
  assert.deepEqual(rect(analyze(''), '.b'), [0, 25, 800, 30]);
});

test('a height that holds all its items does not break it, unless one of them is a percentage of that height', () => {
  assert.deepEqual(rect(analyze('.f{height:60px}'), '.b'), [0, 25, 800, 30]);
  assert.deepEqual(rect(analyze('.f{height:55px}'), '.b'), [0, 25, 800, 30]);
  for (const css of ['.f{height:54px}', '.f{height:60px}.b{height:90%}']) assert.equal(analyze(css).status, 'unknown', css);
});

test('its min-content width is its widest item, so a 1fr column holds it', () => {
  const report = analyze('.o{display:grid;grid-template-columns:1fr;width:30px}');
  assert.deepEqual(rect(report, '.f').slice(2, 3), [40]);
});

test('where a height may break it, or its line is not stretched, it stays Unknown', () => {
  for (const css of ['.f{height:40px}', '.f{max-height:40px}', '.f{align-content:center}', '.f{flex-wrap:wrap-reverse}', '.o{display:grid;grid-template-rows:40px}', '.o{display:grid;grid-template-columns:max-content}'])
    assert.equal(analyze(css).status, 'unknown', css);
});

test('a hidden item of a column with a height is reported once, as in one that does not wrap', () => {
  const hidden = wrap => analyzeHTML('<html lang="en"><body><div class="f"><div class="a"></div><div class="b"></div></div></body></html>', {name: 'P', block: true, reportHiddenBoxes: true, viewport: {min: 200, max: 800, height: {min: 600, max: 600}},
    css: `*{margin:0;box-sizing:border-box}.f{display:flex;flex-direction:column;flex-wrap:${wrap};height:100px}.a{display:none}.b{height:20px}`}).hiddenBoxes;
  assert.equal(hidden('wrap').length, 1);
  assert.deepEqual(hidden('wrap'), hidden('nowrap'));
});

test('text whose width is known within a range is laid out as in a column that does not wrap', () => {
  for (const height of ['', 'height:100px;']) {
    const run = wrap => analyzeHTML('<html lang="en"><body><div class="f"><p class="t">text</p></div></body></html>', {name: 'P', block: true, viewport: {min: 200, max: 800, height: {min: 600, max: 600}},
      css: `*{margin:0;box-sizing:border-box}.f{display:flex;flex-direction:column;align-items:center;${height}flex-wrap:${wrap}}`,
      boxes: {'.t': {wrap: 'normal', minInlineSize: 30, maxInlineSize: 100, intrinsicLow: {minInlineSize: 29, maxInlineSize: 100}, intrinsicBlockSize: 20}}});
    assert.equal(run('nowrap').status, 'verified', JSON.stringify(run('nowrap').diagnostics));
    assert.equal(run('wrap').status, 'verified', JSON.stringify(run('wrap').diagnostics));
  }
});
