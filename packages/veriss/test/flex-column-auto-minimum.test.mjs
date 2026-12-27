import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.ts';

const n = v => String(v).split('/').map(Number).reduce((a, b) => a / b);
// The heights of the column and its items at 320px wide (all constant here), or the status.
const heights = (column, item, items = ['a', 'f'], wrap = x => x) => {
  const html = `<html lang="en"><body>${wrap(`<div class="o">${items.map(c => `<div class="${c}">${c === 'f' ? '' : '<div class="k"></div>'}</div>`).join('')}</div>`)}</body></html>`;
  const report = analyzeHTML(html, {name: 'P', block: true, viewport: {min: 320, max: 320, height: {min: 600, max: 600}},
    css: `*{box-sizing:border-box}body{margin:0}.o{display:flex;flex-direction:column;${column}}.a,.b{${item}}.k{height:40px}.b .k{height:90px}.f{height:30px;flex:none}.g{display:grid;grid-template-rows:300px}`});
  if (report.status === 'unknown') return 'unknown';
  return ['o', ...items].map(c => { const row = report.sizes.find(s => s.box.endsWith(`.${c}`)); return n(row.blockSize.constant) + n(row.blockSize.coefficient) * 320; });
};

test('a flex: 1 item of a column is at least as tall as its content', () => {
  for (const flex of ['flex:1', 'flex:1 1 0px', 'flex:1 1 10px']) {
    assert.deepEqual(heights('height:300px', flex), [300, 270, 30], flex);
    // Too short: the item keeps its content's height and the line overflows.
    assert.deepEqual(heights('height:60px', flex), [60, 40, 30], flex);
    assert.deepEqual(heights('', flex), [70, 40, 30], flex);
    assert.deepEqual(heights('height:60px', `${flex};padding:8px 0;margin:2px 0`, ['a']), [60, 56, ], flex);
  }
  // One item is held at its content and the other takes the rest.
  assert.deepEqual(heights('height:150px', 'flex:1', ['a', 'b']), [150, 60, 90]);
  assert.deepEqual(heights('', 'flex:1', ['a', 'b']), [130, 40, 90]);
  // Its basis is above its content: it shrinks down to it.
  assert.deepEqual(heights('height:100px', 'flex:0 1 100px'), [100, 70, 30]);
});

test('a percentage basis of a column whose height is only a min-height is the content', () => {
  // Free space 300 - 40 - 90 shared equally on top of the content.
  assert.deepEqual(heights('min-height:300px', 'flex:1', ['a', 'b']), [300, 125, 175]);
  assert.deepEqual(heights('min-height:300px', 'flex:1;overflow:hidden', ['a', 'b']), [300, 125, 175]);
  assert.deepEqual(heights('min-height:60px', 'flex:1;overflow:hidden'), [70, 40, 30]);
  // A px basis, or a definite height (declared, or stretched by a grid row).
  assert.deepEqual(heights('min-height:300px', 'flex:1 1 0px', ['a', 'b']), [300, 150, 150]);
  assert.deepEqual(heights('height:300px', 'flex:1', ['a', 'b']), [300, 150, 150]);
  assert.deepEqual(heights('', 'flex:1', ['a', 'b'], x => `<div class="g">${x}</div>`), [300, 150, 150]);
});

test('a content-sized scroll container shrinks below its content in a column', () => {
  assert.deepEqual(heights('height:60px', 'flex:1 1 auto;overflow:hidden'), [60, 30, 30]);
  assert.deepEqual(heights('height:60px', 'flex:0 1 auto;overflow:hidden;padding:20px 0'), [60, 40, 30]);
});

test('a column inside a column has a definite height only where the outer one does', () => {
  const inside = css => x => `<div style="display:flex;flex-direction:column;${css}">${x}</div>`;
  assert.deepEqual(heights('flex:1', 'flex:1', ['a', 'b'], inside('height:300px')), [300, 150, 150]);
  assert.deepEqual(heights('flex:1', 'flex:1', ['a', 'b'], inside('min-height:300px')), [300, 125, 175]);
  assert.deepEqual(heights('', 'flex:1;overflow:hidden', ['a', 'b'], inside('')), [130, 40, 90]);
});

test('growing items below their min-height differ in WebKit: Unknown', () => {
  assert.equal(heights('height:300px', 'flex:1 1 auto;min-height:60px', ['a', 'b']), 'unknown');
  // One growing item takes all the space whatever it starts from.
  assert.deepEqual(heights('height:300px', 'flex:1 1 auto;min-height:60px', ['a']), [300, 300]);
});

test('a percentage height inside an item resolves where the column or its px basis is definite', () => {
  // The height of the item and of its child, height: 50%.
  const child = (column, item) => {
    const report = analyzeHTML('<html lang="en"><body><div class="o"><div class="a"><div class="k"></div></div></div></body></html>', {name: 'P', block: true, viewport: {min: 320, max: 320, height: {min: 600, max: 600}},
      css: `body{margin:0}.o{display:flex;flex-direction:column;${column}}.a{min-height:0;${item}}.k{height:50%}`});
    return report.status === 'unknown' ? 'unknown' : ['a', 'k'].map(c => n(report.sizes.find(s => s.box.endsWith(`.${c}`)).blockSize.constant));
  };
  assert.deepEqual(child('height:300px', 'flex:1'), [300, 150]);
  assert.deepEqual(child('min-height:300px', 'flex:1 1 0px'), [300, 150]);
  assert.deepEqual(child('', 'flex:0 1 100px'), [100, 50]);
  // A percentage basis of an indefinite column is not definite: the child's height is auto in the browsers.
  assert.equal(child('min-height:300px', 'flex:1'), 'unknown');
});
